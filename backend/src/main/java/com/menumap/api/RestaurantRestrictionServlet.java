package com.menumap.api;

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
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;

@WebServlet("/api/business/restrictions")
public class RestaurantRestrictionServlet extends HttpServlet {

    record RestrictionRequest(
            Long restaurantId,
            Long customerId,
            String reason,
            String endsAt
    ) {}

    record Restriction(
            long customerId,
            String email,
            String reason,
            String startsAt,
            String endsAt
    ) {}

    private static final String OWNER_SQL =
            "SELECT 1 FROM owns_restaurant " +
            "WHERE restaurant_id = ? AND business_owner_id = ?";

    private static final String CUSTOMER_SQL =
            "SELECT 1 FROM customer WHERE user_id = ?";

    private static final String LIST_SQL =
            "SELECT r.customer_id, u.email, r.reason, r.starts_at, r.ends_at " +
            "FROM restaurant_customer_restriction r " +
            "JOIN user_account u ON u.user_id = r.customer_id " +
            "WHERE r.restaurant_id = ? " +
            "AND r.is_active = 1 " +
            "AND r.starts_at <= NOW() " +
            "AND (r.ends_at IS NULL OR r.ends_at > NOW()) " +
            "ORDER BY u.email";

    private static final String SAVE_SQL =
            "INSERT INTO restaurant_customer_restriction " +
            "(restaurant_id, customer_id, reason, starts_at, ends_at, is_active) " +
            "VALUES (?, ?, ?, NOW(), ?, 1) " +
            "ON DUPLICATE KEY UPDATE " +
            "reason = VALUES(reason), " +
            "starts_at = NOW(), " +
            "ends_at = VALUES(ends_at), " +
            "is_active = 1";

    private static final String REMOVE_SQL =
            "UPDATE restaurant_customer_restriction " +
            "SET is_active = 0, ends_at = NOW() " +
            "WHERE restaurant_id = ? AND customer_id = ?";

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp)
            throws IOException {

        Long ownerId = CurrentUser.id(req);
        Long restaurantId = number(req.getParameter("restaurantId"));

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (restaurantId == null) {
            Json.error(resp, 400, "restaurantId is required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, restaurantId, ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            List<Restriction> restrictions = new ArrayList<>();

            try (PreparedStatement ps =
                         Database.prepare(conn, LIST_SQL, restaurantId);
                 ResultSet rs = ps.executeQuery()) {

                while (rs.next()) {
                    Timestamp startsAt = rs.getTimestamp("starts_at");
                    Timestamp endsAt = rs.getTimestamp("ends_at");

                    restrictions.add(new Restriction(
                            rs.getLong("customer_id"),
                            rs.getString("email"),
                            rs.getString("reason"),
                            startsAt.toInstant().toString(),
                            endsAt == null ? null : endsAt.toInstant().toString()
                    ));
                }
            }

            Json.write(resp, 200, restrictions);

        } catch (SQLException e) {
            log("Restriction list query failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp)
            throws IOException {

        Long ownerId = CurrentUser.id(req);
        RestrictionRequest body = Json.read(req, RestrictionRequest.class);

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (body == null || body.restaurantId() == null ||
                body.customerId() == null ||
                body.reason() == null ||
                body.reason().isBlank()) {
            Json.error(resp, 400,
                    "restaurantId, customerId, and reason are required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, body.restaurantId(), ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            // without this, a mistyped ID would be "blocked" but never show up in the list
            if (!isCustomer(conn, body.customerId())) {
                Json.error(resp, 404, "No customer account has that ID.");
                return;
            }

            Timestamp endsAt = null;

            if (body.endsAt() != null && !body.endsAt().isBlank()) {
                endsAt = Timestamp.valueOf(body.endsAt().replace("T", " "));
            }

            Database.update(
                    conn,
                    SAVE_SQL,
                    body.restaurantId(),
                    body.customerId(),
                    body.reason().trim(),
                    endsAt
            );

            Json.write(resp, 201, java.util.Map.of(
                    "message", "Customer restriction saved."
            ));

        } catch (IllegalArgumentException e) {
            Json.error(resp, 400,
                    "endsAt must use YYYY-MM-DD HH:MM:SS format.");
        } catch (SQLException e) {
            log("Restriction save failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doDelete(HttpServletRequest req, HttpServletResponse resp)
            throws IOException {

        Long ownerId = CurrentUser.id(req);
        Long restaurantId = number(req.getParameter("restaurantId"));
        Long customerId = number(req.getParameter("customerId"));

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (restaurantId == null || customerId == null) {
            Json.error(resp, 400,
                    "restaurantId and customerId are required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, restaurantId, ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            Database.update(conn, REMOVE_SQL, restaurantId, customerId);
            resp.setStatus(204);

        } catch (SQLException e) {
            log("Restriction removal failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    private static boolean isOwner(
            Connection conn,
            long restaurantId,
            long ownerId
    ) throws SQLException {

        try (PreparedStatement ps =
                     Database.prepare(conn, OWNER_SQL, restaurantId, ownerId);
             ResultSet rs = ps.executeQuery()) {

            return rs.next();
        }
    }

    private static boolean isCustomer(
            Connection conn,
            long customerId
    ) throws SQLException {

        try (PreparedStatement ps =
                     Database.prepare(conn, CUSTOMER_SQL, customerId);
             ResultSet rs = ps.executeQuery()) {

            return rs.next();
        }
    }

    private static Long number(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            return Long.valueOf(value);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}