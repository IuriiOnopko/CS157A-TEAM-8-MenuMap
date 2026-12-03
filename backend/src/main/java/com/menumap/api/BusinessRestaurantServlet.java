package com.menumap.api;

import com.menumap.api.RestaurantServlet.OpeningHours;
import com.menumap.db.Database;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * GET/PUT/POST handles for the restaurants
 *
 * Permits changes to restaurant infromation (except address).
 * Similar to UserSettings
 */

@WebServlet("/api/business/restaurants")
public class BusinessRestaurantServlet extends HttpServlet {

    record OwnedRestaurant(
            long id,
            String name,
            String description,
            String phone,
            String streetAddress,
            String city,
            String state,
            String postalCode,
            boolean isOpen,
            List<OpeningHours> hours
    ) {}

    // Hours is the whole week. Days left out show as "Not listed". Without hours, the hours stay as they are
    record DetailsRequest(
            Long restaurantId,
            String name,
            String description,
            String phone,
            List<OpeningHours> hours
    ) {}

    record OrderingRequest(Long restaurantId, Boolean isOpen) {}

    private static final Set<String> WEEKDAYS = Set.of(
            "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"
    );

    // "09:00" or "23:30", the format the dashboard's time inputs send
    private static final String TIME_FORMAT = "([01]\\d|2[0-3]):[0-5]\\d";

    // column sizes from the restaurant table
    private static final int MAX_NAME = 150;
    private static final int MAX_PHONE = 30;

    private static final String OWNER_SQL =
            "SELECT 1 FROM owns_restaurant "
            + "WHERE restaurant_id = ? "
            + "AND business_owner_id = ?";

    // suspended restaurants (is_active = 0) are off MenuMap, so they aren't managed here either
    private static final String RESTAURANTS_SQL =
            "SELECT r.restaurant_id, r.name, r.description, r.phone, "
            + "r.street_address, r.city, r.state, r.postal_code, r.is_open "
            + "FROM restaurant r "
            + "JOIN owns_restaurant o ON o.restaurant_id = r.restaurant_id "
            + "WHERE o.business_owner_id = ? "
            + "AND r.is_active = 1 "
            + "ORDER BY r.name";

    // same shape as the hours on the customer's restaurant page (RestaurantServlet)
    private static final String HOURS_SQL =
            "SELECT weekday, "
            + "TIME_FORMAT(opens_at, '%H:%i') AS opens_at, "
            + "TIME_FORMAT(closes_at, '%H:%i') AS closes_at, "
            + "is_closed "
            + "FROM restaurant_hours "
            + "WHERE restaurant_id = ? "
            + "ORDER BY weekday";

    private static final String UPDATE_DETAILS_SQL =
            "UPDATE restaurant "
            + "SET name = ?, description = ?, phone = ?, updated_at = NOW() "
            + "WHERE restaurant_id = ?";

    // the week is saved by clearing it and adding back the days that were sent
    private static final String CLEAR_HOURS_SQL =
            "DELETE FROM restaurant_hours "
            + "WHERE restaurant_id = ?";

    private static final String ADD_DAY_SQL =
            "INSERT INTO restaurant_hours "
            + "(restaurant_id, weekday, opens_at, closes_at, is_closed) "
            + "VALUES (?, ?, ?, ?, ?)";

    // OrderServlet turns orders away while is_open = 0
    private static final String UPDATE_ORDERING_SQL =
            "UPDATE restaurant "
            + "SET is_open = ?, updated_at = NOW() "
            + "WHERE restaurant_id = ?";

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        Long ownerId = CurrentUser.id(req);

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            List<OwnedRestaurant> restaurants = new ArrayList<>();

            try (PreparedStatement ps = Database.prepare(conn, RESTAURANTS_SQL, ownerId);
                 ResultSet rs = ps.executeQuery()) {

                while (rs.next()) {
                    long id = rs.getLong("restaurant_id");

                    restaurants.add(new OwnedRestaurant(
                            id,
                            rs.getString("name"),
                            rs.getString("description"),
                            rs.getString("phone"),
                            rs.getString("street_address"),
                            rs.getString("city"),
                            rs.getString("state"),
                            rs.getString("postal_code"),
                            rs.getBoolean("is_open"),
                            hours(conn, id)
                    ));
                }
            }

            Json.write(resp, 200, restaurants);

        } catch (SQLException e) {
            log("Owner restaurant query failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doPut(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        Long ownerId = CurrentUser.id(req);
        DetailsRequest body = Json.read(req, DetailsRequest.class);

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (body == null || body.restaurantId() == null) {
            Json.error(resp, 400, "restaurantId is required.");
            return;
        }

        String problem = checkDetails(body);
        if (problem != null) {
            Json.error(resp, 400, problem);
            return;
        }

        // details and hours are saved together; closing without commit() rolls both back
        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, body.restaurantId(), ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            conn.setAutoCommit(false);

            Database.update(
                    conn,
                    UPDATE_DETAILS_SQL,
                    body.name().trim(),
                    blankToNull(body.description()),
                    blankToNull(body.phone()),
                    body.restaurantId()
            );

            if (body.hours() != null) {
                Database.update(conn, CLEAR_HOURS_SQL, body.restaurantId());

                // a closed day keeps no times
                for (OpeningHours day : body.hours()) {
                    Database.update(
                            conn,
                            ADD_DAY_SQL,
                            body.restaurantId(),
                            day.weekday(),
                            day.isClosed() ? null : day.opensAt(),
                            day.isClosed() ? null : day.closesAt(),
                            day.isClosed()
                    );
                }
            }

            conn.commit();
            resp.setStatus(204); // saved, nothing to send back

        } catch (SQLException e) {
            log("Saving restaurant details failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        Long ownerId = CurrentUser.id(req);
        OrderingRequest body = Json.read(req, OrderingRequest.class);

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (body == null || body.restaurantId() == null || body.isOpen() == null) {
            Json.error(resp, 400, "restaurantId and isOpen are required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, body.restaurantId(), ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            Database.update(conn, UPDATE_ORDERING_SQL, body.isOpen(), body.restaurantId());
            resp.setStatus(204); // saved, nothing to send back

        } catch (SQLException e) {
            log("Updating ordering failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    // Verbose output
    // Returns what's wrong with the request for the owner to fix, or null when it can be saved
    private static String checkDetails(DetailsRequest body) {
        if (body.name() == null || body.name().isBlank())
            return "Restaurant name is required.";

        if (body.name().trim().length() > MAX_NAME)
            return "Restaurant name can be at most " + MAX_NAME + " characters.";

        if (body.phone() != null && body.phone().trim().length() > MAX_PHONE)
            return "Phone number can be at most " + MAX_PHONE + " characters.";

        if (body.hours() == null)
            return null;

        Set<String> seen = new HashSet<>();

        for (OpeningHours day : body.hours()) {
            if (day == null || !WEEKDAYS.contains(day.weekday()))
                return "Each day of the hours needs a weekday from MONDAY to SUNDAY.";

            if (!seen.add(day.weekday()))
                return day.weekday() + " is listed twice.";

            if (day.isClosed())
                continue;

            if (!isTime(day.opensAt()) || !isTime(day.closesAt()))
                return "Opening and closing times must look like 09:00 (" + day.weekday() + ").";
        }

        return null;
    }

    

    private static List<OpeningHours> hours(Connection conn, long restaurantId) throws SQLException {
        List<OpeningHours> hours = new ArrayList<>();

        try (PreparedStatement ps = Database.prepare(conn, HOURS_SQL, restaurantId);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                hours.add(new OpeningHours(
                        rs.getString("weekday"),
                        rs.getString("opens_at"),
                        rs.getString("closes_at"),
                        rs.getBoolean("is_closed")
                ));
            }
        }

        return hours;
    }

    private static boolean isOwner(Connection conn, long restaurantId, long ownerId) throws SQLException {
        try (PreparedStatement ps = Database.prepare(conn, OWNER_SQL, restaurantId, ownerId);
             ResultSet rs = ps.executeQuery()) {

            return rs.next();
        }
    }

    private static boolean isTime(String value) {
        return value != null && value.matches(TIME_FORMAT);
    }

    // an emptied field is stored as NULL, so customers see "no phone" rather than a blank one
    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
