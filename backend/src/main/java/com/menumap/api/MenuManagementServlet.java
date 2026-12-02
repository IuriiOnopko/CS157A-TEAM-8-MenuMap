package com.menumap.api;

import com.menumap.db.Database;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@WebServlet("/api/business/menu")
public class MenuManagementServlet extends HttpServlet {

    record MenuRequest(
            Long restaurantId,
            String type,
            Integer categoryId,
            String name,
            String description,
            BigDecimal price,
            Boolean available,
            Integer displayOrder
    ) {}

    record MenuItem(
            int id,
            String name,
            String description,
            BigDecimal price,
            boolean available
    ) {}

    record MenuCategory(
            int id,
            String name,
            String description,
            int displayOrder,
            List<MenuItem> items
    ) {}

    private static final String OWNER_SQL =
            "SELECT 1 FROM owns_restaurant " +
            "WHERE restaurant_id = ? AND business_owner_id = ?";

    private static final String CATEGORY_SQL =
            "SELECT category_id, name, description, display_order " +
            "FROM menu_category " +
            "WHERE restaurant_id = ? AND is_active = 1 " +
            "ORDER BY display_order, name";

    private static final String ITEM_SQL =
            "SELECT category_id, item_id, name, description, price, is_available " +
            "FROM menu_item " +
            "WHERE restaurant_id = ? " +
            "ORDER BY category_id, name";

    private static final String NEXT_CATEGORY_SQL =
            "SELECT COALESCE(MAX(category_id), 0) + 1 " +
            "FROM menu_category WHERE restaurant_id = ?";

    private static final String NEXT_ITEM_SQL =
            "SELECT COALESCE(MAX(item_id), 0) + 1 " +
            "FROM menu_item WHERE restaurant_id = ? AND category_id = ?";

    private static final String INSERT_CATEGORY_SQL =
            "INSERT INTO menu_category " +
            "(restaurant_id, category_id, name, display_order, description, is_active) " +
            "VALUES (?, ?, ?, ?, ?, 1)";

    private static final String INSERT_ITEM_SQL =
            "INSERT INTO menu_item " +
            "(restaurant_id, category_id, item_id, name, description, price, " +
            "is_available, created_at, updated_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())";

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

            Map<Integer, MenuCategory> categories = new LinkedHashMap<>();

            try (PreparedStatement ps =
                         Database.prepare(conn, CATEGORY_SQL, restaurantId);
                 ResultSet rs = ps.executeQuery()) {

                while (rs.next()) {
                    categories.put(
                            rs.getInt("category_id"),
                            new MenuCategory(
                                    rs.getInt("category_id"),
                                    rs.getString("name"),
                                    rs.getString("description"),
                                    rs.getInt("display_order"),
                                    new ArrayList<>()
                            )
                    );
                }
            }

            try (PreparedStatement ps =
                         Database.prepare(conn, ITEM_SQL, restaurantId);
                 ResultSet rs = ps.executeQuery()) {

                while (rs.next()) {
                    MenuCategory category =
                            categories.get(rs.getInt("category_id"));

                    if (category != null) {
                        category.items().add(
                                new MenuItem(
                                        rs.getInt("item_id"),
                                        rs.getString("name"),
                                        rs.getString("description"),
                                        rs.getBigDecimal("price"),
                                        rs.getBoolean("is_available")
                                )
                        );
                    }
                }
            }

            Json.write(resp, 200, new ArrayList<>(categories.values()));

        } catch (SQLException e) {
            log("Business menu query failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    @Override
    protected void doPost(
            HttpServletRequest req,
            HttpServletResponse resp
    ) throws IOException {

        Long ownerId = CurrentUser.id(req);
        MenuRequest body = Json.read(req, MenuRequest.class);

        if (ownerId == null) {
            Json.error(resp, 401, "Sign in with a business account.");
            return;
        }

        if (body == null ||
                body.restaurantId() == null ||
                body.type() == null ||
                body.name() == null ||
                body.name().isBlank()) {

            Json.error(resp, 400,
                    "restaurantId, type, and name are required.");
            return;
        }

        try (Connection conn = Database.getConnection()) {
            if (!isOwner(conn, body.restaurantId(), ownerId)) {
                Json.error(resp, 403, "You do not own this restaurant.");
                return;
            }

            if ("category".equalsIgnoreCase(body.type())) {
                addCategory(conn, body);
            } else if ("item".equalsIgnoreCase(body.type())) {
                addItem(conn, body);
            } else {
                Json.error(resp, 400,
                        "type must be either category or item.");
                return;
            }

            Json.write(resp, 201, Map.of(
                    "message", "Menu entry created successfully."
            ));

        } catch (IllegalArgumentException e) {
            Json.error(resp, 400, e.getMessage());
        } catch (SQLException e) {
            log("Business menu insert failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }

    private static void addCategory(
            Connection conn,
            MenuRequest body
    ) throws SQLException {

        int displayOrder = body.displayOrder() == null
                ? 0
                : body.displayOrder();

        int categoryId;

        try (PreparedStatement ps =
                     Database.prepare(
                             conn,
                             NEXT_CATEGORY_SQL,
                             body.restaurantId()
                     );
             ResultSet rs = ps.executeQuery()) {

            rs.next();
            categoryId = rs.getInt(1);
        }

        Database.update(
                conn,
                INSERT_CATEGORY_SQL,
                body.restaurantId(),
                categoryId,
                body.name().trim(),
                displayOrder,
                body.description()
        );
    }

    private static void addItem(
            Connection conn,
            MenuRequest body
    ) throws SQLException {

        if (body.categoryId() == null) {
            throw new IllegalArgumentException(
                    "categoryId is required for a menu item."
            );
        }

        if (body.price() == null ||
                body.price().compareTo(BigDecimal.ZERO) < 0) {

            throw new IllegalArgumentException(
                    "A non-negative price is required."
            );
        }

        if (!categoryExists(
                conn,
                body.restaurantId(),
                body.categoryId()
        )) {
            throw new IllegalArgumentException(
                    "The selected menu category does not exist."
            );
        }

        int itemId;

        try (PreparedStatement ps =
                     Database.prepare(
                             conn,
                             NEXT_ITEM_SQL,
                             body.restaurantId(),
                             body.categoryId()
                     );
             ResultSet rs = ps.executeQuery()) {

            rs.next();
            itemId = rs.getInt(1);
        }

        boolean available = body.available() == null ||
                body.available();

        Database.update(
                conn,
                INSERT_ITEM_SQL,
                body.restaurantId(),
                body.categoryId(),
                itemId,
                body.name().trim(),
                body.description(),
                body.price(),
                available
        );
    }

    private static boolean categoryExists(
            Connection conn,
            long restaurantId,
            int categoryId
    ) throws SQLException {

        String sql =
                "SELECT 1 FROM menu_category " +
                "WHERE restaurant_id = ? " +
                "AND category_id = ? " +
                "AND is_active = 1";

        try (PreparedStatement ps =
                     Database.prepare(
                             conn,
                             sql,
                             restaurantId,
                             categoryId
                     );
             ResultSet rs = ps.executeQuery()) {

            return rs.next();
        }
    }

    private static boolean isOwner(
            Connection conn,
            long restaurantId,
            long ownerId
    ) throws SQLException {

        try (PreparedStatement ps =
                     Database.prepare(
                             conn,
                             OWNER_SQL,
                             restaurantId,
                             ownerId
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