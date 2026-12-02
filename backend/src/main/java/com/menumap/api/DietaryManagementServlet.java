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
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@WebServlet("/api/business/dietary")
public class DietaryManagementServlet extends HttpServlet {

    record DietaryRequest(
            Long restaurantId,
            Long categoryId,
            Long itemId,
            Long classificationId
    ) {}

    record Classification(
            long id,
            String name,
            String description
    ) {}

    record Assignment(
            long categoryId,
            long itemId,
            String itemName,
            long classificationId,
            String classificationName
    ) {}

    private static final String OWNER_SQL =
            "SELECT 1 FROM owns_restaurant " +
            "WHERE restaurant_id = ? AND business_owner_id = ?";

    private static final String CLASSIFICATIONS_SQL =
            "SELECT classification_id, name, description " +
            "FROM dietary_classification ORDER BY name";

    private static final String ASSIGNMENTS_SQL =
            "SELECT idc.category_id, idc.item_id, " +
            "mi.name AS item_name, " +
            "dc.classification_id, dc.name AS classification_name " +
            "FROM item_dietary_classification idc " +
            "JOIN menu_item mi ON " +
            "mi.restaurant_id = idc.restaurant_id AND " +
            "mi.category_id = idc.category_id AND " +
            "mi.item_id = idc.item_id " +
            "JOIN dietary_classification dc ON " +
            "dc.classification_id = idc.classification_id " +
            "WHERE idc.restaurant_id = ? " +
            "ORDER BY mi.name, dc.name";

    private static final String ITEM_OWNER_SQL =
            "SELECT 1 FROM menu_item " +
            "WHERE restaurant_id = ? " +
            "AND category_id = ? " +
            "AND item_id = ?";

    private static final String ADD_SQL =
            "INSERT IGNORE INTO item_dietary_classification " +
            "(restaurant_id, category_id, item_id, classification_id) " +
            "VALUES (?, ?, ?, ?)";

    private static final String REMOVE_SQL =
            "DELETE FROM item_dietary_classification " +
            "WHERE restaurant_id = ? " +
            "AND category_id = ? " +
            "AND item_id = ? " +
            "AND classification_id = ?";

    @Override
    protected void doGet(
            HttpServletRequest req,
            HttpServletResponse resp
    ) throws IOException {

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

            List<Classification> classifications = new ArrayList<>();

            try (PreparedStatement ps =
                         Database.prepare(conn, CLASSIFICATIONS_SQL);
                 ResultSet rs = ps.executeQuery()) {

                while (rs.next()) {
                    classifications.add(new Classification(
                            rs.getLong("classification_id"),
                            rs.getString("name"),
                            rs.getString("description")
                    ));
                }
            }

            List<Assignment> assignments = new ArrayList<>();

            try (PreparedStatement ps =
                         Database.prepare(conn, ASSIGNMENTS_SQL, restaurantId);
                 ResultSet rs = ps.executeQuery()) {

                while (rs.next()) {
                    assignments.add(new Assignment(
                            rs.getLong("category_id"),
                            rs.getLong("item_id"),
                            rs.getString("item_name"),
                            rs.getLong("classification_id"),
                            rs.getString("classification_name")
                    ));
                }
            }

            Json.write(resp, 200, Map.of(
                    "classifications", classifications,
                    "assignments", assignments
            ));

        } catch (SQLException e) {
            log("Dietary management query failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doPost(
            HttpServletRequest req,
            HttpServletResponse resp
    ) throws IOException {

        Long ownerId = CurrentUser.id(req);
        DietaryRequest body = Json.read(req, DietaryRequest.class);

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (body == null ||
                body.restaurantId() == null ||
                body.categoryId() == null ||
                body.itemId() == null ||
                body.classificationId() == null) {

            Json.error(resp, 400,
                    "restaurantId, categoryId, itemId, and classificationId are required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, body.restaurantId(), ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            if (!itemBelongsToRestaurant(
                    conn,
                    body.restaurantId(),
                    body.categoryId(),
                    body.itemId()
            )) {
                Json.error(resp, 400,
                        "The menu item does not belong to this restaurant.");
                return;
            }

            Database.update(
                    conn,
                    ADD_SQL,
                    body.restaurantId(),
                    body.categoryId(),
                    body.itemId(),
                    body.classificationId()
            );

            Json.write(resp, 201, Map.of(
                    "message", "Dietary classification assigned."
            ));

        } catch (SQLException e) {
            log("Dietary classification assignment failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doDelete(
            HttpServletRequest req,
            HttpServletResponse resp
    ) throws IOException {

        Long ownerId = CurrentUser.id(req);
        Long restaurantId = number(req.getParameter("restaurantId"));
        Long categoryId = number(req.getParameter("categoryId"));
        Long itemId = number(req.getParameter("itemId"));
        Long classificationId =
                number(req.getParameter("classificationId"));

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (restaurantId == null ||
                categoryId == null ||
                itemId == null ||
                classificationId == null) {

            Json.error(resp, 400,
                    "restaurantId, categoryId, itemId, and classificationId are required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, restaurantId, ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            if (!itemBelongsToRestaurant(
                    conn,
                    restaurantId,
                    categoryId,
                    itemId
            )) {
                Json.error(resp, 400,
                        "The menu item does not belong to this restaurant.");
                return;
            }

            Database.update(
                    conn,
                    REMOVE_SQL,
                    restaurantId,
                    categoryId,
                    itemId,
                    classificationId
            );

            resp.setStatus(204);

        } catch (SQLException e) {
            log("Dietary classification removal failed", e);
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

    private static boolean itemBelongsToRestaurant(
            Connection conn,
            long restaurantId,
            long categoryId,
            long itemId
    ) throws SQLException {

        try (PreparedStatement ps =
                     Database.prepare(
                             conn,
                             ITEM_OWNER_SQL,
                             restaurantId,
                             categoryId,
                             itemId
                     );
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