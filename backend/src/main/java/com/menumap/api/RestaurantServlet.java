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
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * GET /api/restaurants?q=&diet=&maxCalories=&open=1&south=&west=&north=&east=   search (no sign-in needed)
 * GET /api/restaurants/{id}                           one restaurant with its hours and menu
 *
 * Every word of q has to match the restaurant (name, city, description, cuisine)
 * or one of its dishes (name, description, dietary label).
 * diet can be repeated (diet=2&diet=5). diet and maxCalories keep restaurants that have
 * at least one available dish meeting all of them together.
 * south, west, north and east (in degrees) limit the search to the part of the map being viewed.
 * An area wider or taller than MAX_AREA_DEGREES is cut down to that size around its center.
 * isOpen (and open=1) means open right now: the owner is taking orders and today's posted hours
 * include this moment (see OpenNow).
 * Suspended restaurants (is_active = 0) never show up.
 */
@WebServlet({"/api/restaurants", "/api/restaurants/*"})
public class RestaurantServlet extends HttpServlet {

    record RestaurantSummary(
            long id,
            String name,
            String description,
            String phone,
            String streetAddress,
            String city,
            String state,
            String postalCode,
            double lat,
            double lng,
            Integer priceLevel,
            boolean isOpen,
            List<String> cuisines,
            List<String> matchingItems
    ) {}

    record OpeningHours(
            String weekday,
            String opensAt,
            String closesAt,
            boolean isClosed
    ) {}

    record Nutrition(
            String servingSize,
            BigDecimal calories,
            BigDecimal proteinG,
            BigDecimal carbohydratesG,
            BigDecimal fatG,
            BigDecimal sodiumMg
    ) {}

    record MenuItem(
            int categoryId,
            int itemId,
            String name,
            String description,
            BigDecimal price,
            boolean isAvailable,
            Nutrition nutrition,
            List<String> dietary,
            List<String> allergens
    ) {}

    record MenuCategory(
            int id,
            String name,
            String description,
            List<MenuItem> items
    ) {}

    // restriction is set when the signed-in customer isn't allowed to order here
    record RestaurantDetail(
            RestaurantSummary restaurant,
            List<OpeningHours> hours,
            List<MenuCategory> menu,
            Restrictions.Restriction restriction
    ) {}

    // the part of the map being searched, in degrees
    record Area(
            double south,
            double west,
            double north,
            double east
    ) {
        // return in the order IN_AREA uses them 
        List<Object> params() {
            return List.of(south, north, west, east);
        }
    }

    private static final int MAX_WORDS = 8;
    private static final int MAX_DIETS = 10;
    private static final int MAX_MATCHES_SHOWN = 3;

    // the widest and tallest area searched is 1.5 degrees, which is about 165 km north to south.
    // A map zoomed out further is searched only this much around its center
    private static final double MAX_AREA_DEGREES = 1.5;

    // coordinates is stored as POINT(longitude, latitude),
    // so ST_X gives the longitude and ST_Y the latitude.
    private static final String RESTAURANT_SQL =
            "SELECT r.restaurant_id, r.name, r.description, r.phone, "
            + "r.street_address, r.city, r.state, r.postal_code, "
            + "ST_Y(r.coordinates) AS lat, "
            + "ST_X(r.coordinates) AS lng, "
            + "r.price_level, r.is_open, "
            // retrieves cuisinesm, using GROUP_CONCAT to combine all into one output
                + "(SELECT GROUP_CONCAT(c.name ORDER BY rc.is_primary DESC, c.name SEPARATOR '|') "
                + "FROM restaurant_cuisine rc, cuisine c "
                + "WHERE rc.restaurant_id = r.restaurant_id "
                + "AND rc.cuisine_id = c.cuisine_id) AS cuisines "
            + "FROM restaurant r "
            + "WHERE r.is_active = 1";

    private static final String ONE_RESTAURANT_SQL =
            RESTAURANT_SQL + " AND r.restaurant_id = ?";

    // keeps restaurants inside the map area being searched (4 params: south, north, west, east)
    private static final String IN_AREA =
            " AND ST_Y(r.coordinates) BETWEEN ? AND ? "
            + "AND ST_X(r.coordinates) BETWEEN ? AND ?";

    // one search word compared against a menu item's name, description or a dietary label (3 params)
    private static final String WORD_MATCHES_DISH =
            "(mi.name LIKE ? "
            + "OR mi.description LIKE ? "
            + "OR EXISTS (SELECT * "
            + "FROM item_dietary_classification idc, dietary_classification dc "
            + "WHERE idc.restaurant_id = mi.restaurant_id "
            + "AND idc.category_id = mi.category_id "
            + "AND idc.item_id = mi.item_id "
            + "AND idc.classification_id = dc.classification_id "
            + "AND dc.name LIKE ?))";

    // one search word compared across the restaurant's name, city, description,
    // a cuisine, or any of its menu items (7 params)
    private static final String WORD_MATCHES_RESTAURANT =
            " AND (r.name LIKE ? "
            + "OR r.city LIKE ? "
            + "OR r.description LIKE ? "
            + "OR EXISTS (SELECT * "
            + "FROM restaurant_cuisine rc, cuisine c "
            + "WHERE rc.restaurant_id = r.restaurant_id "
            + "AND rc.cuisine_id = c.cuisine_id "
            + "AND c.name LIKE ?) "
            + "OR EXISTS (SELECT * "
            + "FROM menu_item mi "
            + "WHERE mi.restaurant_id = r.restaurant_id "
            + "AND " + WORD_MATCHES_DISH + "))";

    // the diet filter for a dish (AKA menu item), added once for every diet picked
    private static final String DISH_HAS_DIET =
            " AND EXISTS (SELECT * "
            + "FROM item_dietary_classification idc "
            + "WHERE idc.restaurant_id = mi.restaurant_id "
            + "AND idc.category_id = mi.category_id "
            + "AND idc.item_id = mi.item_id "
            + "AND idc.classification_id = ?)";

    // the calorie filter for a dish. None of the three ids is unique alone, so all are compared
    private static final String DISH_MAX_CALORIES =
            " AND EXISTS (SELECT * "
            + "FROM nutrition_fact nf "
            + "WHERE nf.restaurant_id = mi.restaurant_id "
            + "AND nf.category_id = mi.category_id "
            + "AND nf.item_id = mi.item_id "
            + "AND nf.calories <= ?)";

    // weekday is an ENUM, so ORDER BY sorts it MONDAY..SUNDAY.
    // TIME_FORMAT turns "11:00:00" into "11:00"
    private static final String HOURS_SQL =
            "SELECT weekday, "
            + "TIME_FORMAT(opens_at, '%H:%i') AS opens_at, "
            + "TIME_FORMAT(closes_at, '%H:%i') AS closes_at, "
            + "is_closed "
            + "FROM restaurant_hours "
            + "WHERE restaurant_id = ? "
            + "ORDER BY weekday";

    // ignores inactive categories
    private static final String CATEGORY_SQL =
            "SELECT category_id, name, description "
            + "FROM menu_category "
            + "WHERE restaurant_id = ? "
            + "AND is_active = 1 "
            + "ORDER BY display_order, name";

    // every dish with its nutrition facts, dietary labels and allergens
    // (a dish has an allergen if any of its ingredients does).
    // LEFT JOIN keeps dishes with no nutrition fact row, 
    // using NULL for the missing columns (cannot gurantee nutrition fact, without stricter rules)
    private static final String ITEM_SQL =
            "SELECT mi.category_id, mi.item_id, mi.name, "
            + "mi.description, mi.price, mi.is_available, "

            // nutrition
            + "nf.serving_size, nf.calories, nf.protein_g, "
            + "nf.carbohydrates_g, nf.fat_g, nf.sodium_mg, "

            // dietary classifications
            + "(SELECT GROUP_CONCAT(dc.name ORDER BY dc.name SEPARATOR '|') "
            + "FROM item_dietary_classification idc, dietary_classification dc "
            + "WHERE idc.restaurant_id = mi.restaurant_id "
            + "AND idc.category_id = mi.category_id "
            + "AND idc.item_id = mi.item_id "
            + "AND idc.classification_id = dc.classification_id) AS dietary, "

            // allergens
            + "(SELECT GROUP_CONCAT(DISTINCT a.name ORDER BY a.name SEPARATOR '|') "
            + "FROM menu_item_ingredient mii, ingredient_allergen ia, allergen a "
            + "WHERE mii.restaurant_id = mi.restaurant_id "
            + "AND mii.category_id = mi.category_id "
            + "AND mii.item_id = mi.item_id "
            + "AND mii.ingredient_id = ia.ingredient_id "
            + "AND ia.allergen_id = a.allergen_id) AS allergens "

            // the dishes themselves
            + "FROM menu_item mi "
            + "LEFT JOIN nutrition_fact nf "
            + "ON nf.restaurant_id = mi.restaurant_id "
            + "AND nf.category_id = mi.category_id "
            + "AND nf.item_id = mi.item_id "
            + "WHERE mi.restaurant_id = ? "
            + "ORDER BY mi.name";

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String path = req.getPathInfo();

        try (Connection conn = Database.getConnection()) {
            if (path == null || path.equals("/"))
                Json.write(resp, 200, search(conn, req));
            else
                Json.write(resp, 200, detail(conn, path, CurrentUser.id(req)));
            

        } catch (ApiError e) {
            Json.error(resp, e.status, e.getMessage());
        } catch (SQLException e) {
            log("Restaurant query failed", e);
            Json.error(resp, 503, "Database unavailable");
        }
    }


    private static List<RestaurantSummary> search(Connection conn, HttpServletRequest req)
            throws SQLException, ApiError {

        // unpack the query params
        // words are capped at MAX_WORDS, so a huge search won't turn into a huge SQL statement
        String q = req.getParameter("q");
        List<String> words = q == null || q.isBlank() ? List.of()
                : Arrays.stream(q.trim().split("\\s+")).limit(MAX_WORDS).toList();

        List<Integer> dietIds = dietParams(req);
        Integer maxCalories = intParam(req, "maxCalories");
        Area area = areaParam(req);

        // the conditions a dish has to meet: available + the diet and calorie filters if given.
        // Every diet adds its own EXISTS on the same dish, so one dish has to carry all of the labels
        // Partial match avoided
        String dishFilters = "mi.is_available = 1";
        List<Object> dishParams = new ArrayList<>();

        for (Integer dietId : dietIds) {
            dishFilters += DISH_HAS_DIET;
            dishParams.add(dietId);
        }

        if (maxCalories != null) {
            dishFilters += DISH_MAX_CALORIES;
            dishParams.add(maxCalories);
        }

        String sql = RESTAURANT_SQL;
        List<Object> params = new ArrayList<>();

        // only the part of the map being viewed
        if (area != null) {
            sql += IN_AREA;
            params.addAll(area.params());
        }

        // every word has to match (joined with AND)
        for (String word : words) {
            sql += WORD_MATCHES_RESTAURANT;
            String pattern = like(word); // turns it into "%word%"
            
            params.addAll(List.of(pattern, pattern, pattern, pattern, pattern, pattern, pattern)); // 7 params
        }

        // with filters, the restaurant needs at least one dish that passes them
        if (!dishParams.isEmpty()) {
            sql += " AND EXISTS (SELECT * "
                    + "FROM menu_item mi "
                    + "WHERE mi.restaurant_id = r.restaurant_id "
                    + "AND " + dishFilters + ")";

            params.addAll(dishParams);
        }

        // the owner has to be taking orders. Their posted hours are checked below, as the rows are read
        boolean openOnly = "1".equals(req.getParameter("open"));
        if (openOnly)
            sql += " AND r.is_open = 1";

        sql += " ORDER BY r.name";

        // run it, attaching the dishes that explain why each restaurant matched
        Map<Long, List<String>> matches = matchingDishes(conn, words, dishFilters, dishParams, area);
        Set<Long> closedByHours = OpenNow.closedByHours(conn);
        List<RestaurantSummary> result = new ArrayList<>();

        try (PreparedStatement ps = Database.prepare(conn, sql, params.toArray());
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                List<String> dishes = matches.getOrDefault(rs.getLong("restaurant_id"), List.of());
                RestaurantSummary restaurant = summary(rs, dishes, closedByHours);

                if (openOnly && !restaurant.isOpen())
                    continue;

                result.add(restaurant);
            }
        }

        return result;
    }

    // names of the dishes that explain each result (matches in dishes)
    private static Map<Long, List<String>> matchingDishes(
            Connection conn,
            List<String> words,
            String dishFilters,
            List<Object> dishParams,
            Area area
        ) throws SQLException {

        Map<Long, List<String>> matches = new HashMap<>();

        if (words.isEmpty() && dishParams.isEmpty())
            return matches;

        // a dish counts if it passes the filters and matches at least one of the words.
        // Each dish has one restaurant, so joining it adds no rows and lets the map area apply
        String sql = "SELECT mi.restaurant_id, mi.name "
                + "FROM menu_item mi "
                + "JOIN restaurant r ON r.restaurant_id = mi.restaurant_id "
                + "WHERE " + dishFilters;

        List<Object> params = new ArrayList<>(dishParams);

        if (area != null) {
            sql += IN_AREA;
            params.addAll(area.params());
        }

        // starts the OR chain with FALSE, so every word can simply add " OR ..."
        if (!words.isEmpty()) {
            sql += " AND (FALSE";

            for (String word : words) {
                sql += " OR " + WORD_MATCHES_DISH;
                String pattern = like(word);

                params.addAll(List.of(pattern, pattern, pattern)); // 3 params
            }

            sql += ")";
        }

        sql += " ORDER BY mi.name";

        // groups the dish names by restaurant, keeping only the first few of each
        try (PreparedStatement ps = Database.prepare(conn, sql, params.toArray());
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                long id = rs.getLong("restaurant_id");

                if (!matches.containsKey(id))
                    matches.put(id, new ArrayList<>());

                List<String> names = matches.get(id);

                if (names.size() < MAX_MATCHES_SHOWN)
                    names.add(rs.getString("name"));
            }
        }

        return matches;
    }

    // returns null if missing or blank, throws 400 if it isn't a whole number
    private static Integer intParam(HttpServletRequest req, String name) throws ApiError {
        return wholeNumber(req.getParameter(name));
    }

    // every diet=... value in order, skipping blanks and repeats.
    // Capped at MAX_DIETS, like the search words, so the SQL can't grow without limit
    private static List<Integer> dietParams(HttpServletRequest req) throws ApiError {
        String[] values = req.getParameterValues("diet");
        Set<Integer> dietIds = new LinkedHashSet<>();

        if (values == null)
            return List.of();

        for (String value : values) {
            Integer dietId = wholeNumber(value);

            if (dietId != null && dietIds.size() < MAX_DIETS)
                dietIds.add(dietId);
        }

        return new ArrayList<>(dietIds);
    }

    private static Integer wholeNumber(String value) throws ApiError {
        if (value == null || value.isBlank())
            return null;

        try {
            return Integer.valueOf(value.trim());
        } catch (NumberFormatException e) {
            throw new ApiError(400, "diet and maxCalories must be whole numbers.");
        }
    }

    // the map area to search, or null when none is given (then every restaurant is searched).
    // An area wider or taller than MAX_AREA_DEGREES is cut down to that size around its center.
    // Done for optimization purposes. 
    private static Area areaParam(HttpServletRequest req) throws ApiError {
        Double south = degreesParam(req, "south", 90);
        Double west = degreesParam(req, "west", 180);
        Double north = degreesParam(req, "north", 90);
        Double east = degreesParam(req, "east", 180);

        if (south == null && west == null && north == null && east == null)
            return null;

        if (south == null || west == null || north == null || east == null)
            throw new ApiError(400, "The map area needs all of south, west, north and east.");

        if (south > north || west > east)
            throw new ApiError(400, "The map area's south can't be above its north, or its west past its east.");

        double half = MAX_AREA_DEGREES / 2;
        double centerLat = (south + north) / 2;
        double centerLng = (west + east) / 2;

        return new Area(
                Math.max(south, centerLat - half),
                Math.max(west, centerLng - half),
                Math.min(north, centerLat + half),
                Math.min(east, centerLng + half)
        );
    }

    // a latitude or longitude between -limit and limit. Null if missing or blank, 400 otherwise
    private static Double degreesParam(HttpServletRequest req, String name, double limit) throws ApiError {
        String value = req.getParameter(name);

        if (value == null || value.isBlank()) {
            return null;
        }

        try {
            double degrees = Double.parseDouble(value.trim());

            // NaN fails both comparisons, so it is rejected too
            if (degrees >= -limit && degrees <= limit) {
                return degrees;
            }
        } catch (NumberFormatException e) {
            // not a number: reported below
        }

        throw new ApiError(400, "The map area must be in degrees: latitude -90 to 90, longitude -180 to 180.");
    }

    // surrounds the word with "%" so it can match anywhere, and escapes LIKE's special characters:
    // the user's \ becomes \\, % becomes \% and _ becomes \_ so they are searched for literally
    private static String like(String word) {
        String escaped = word
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");

        return "%" + escaped + "%";
    }


    private static RestaurantDetail detail(Connection conn, String path, Long customerId)
            throws SQLException, ApiError {

        long id;

        try {
            id = Long.parseLong(path.substring(1)); // path is "/{id}"
        } catch (NumberFormatException e) {
            throw new ApiError(404, "Restaurant not found.");
        }

        RestaurantSummary restaurant;

        try (PreparedStatement ps = Database.prepare(conn, ONE_RESTAURANT_SQL, id);
             ResultSet rs = ps.executeQuery()) {

            if (!rs.next()) {
                throw new ApiError(404, "Restaurant not found.");
            }

            restaurant = summary(rs, List.of(), OpenNow.closedByHours(conn));
        }

        return new RestaurantDetail(
                restaurant,
                hours(conn, id),
                menu(conn, id),
                Restrictions.activeFor(conn, id, customerId)
        );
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

    private static List<MenuCategory> menu(Connection conn, long restaurantId) throws SQLException {
        // the query returns categories in display order.
        // A plain HashMap can't be used, since it would put them in category_id order
        Map<Integer, MenuCategory> categories = new LinkedHashMap<>();

        try (PreparedStatement ps = Database.prepare(conn, CATEGORY_SQL, restaurantId);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                int id = rs.getInt("category_id");

                categories.put(id, new MenuCategory(
                        id,
                        rs.getString("name"),
                        rs.getString("description"),
                        new ArrayList<>()
                ));
            }
        }

        // each dish goes into its category
        try (PreparedStatement ps = Database.prepare(conn, ITEM_SQL, restaurantId); ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                MenuCategory category = categories.get(rs.getInt("category_id"));

                if (category == null)
                    continue; // its category is inactive (ITEM_SQL loads all of them)

                category.items().add(new MenuItem(
                        category.id(),
                        rs.getInt("item_id"),
                        rs.getString("name"),
                        rs.getString("description"),
                        rs.getBigDecimal("price"),
                        rs.getBoolean("is_available"),
                        nutrition(rs),
                        list(rs.getString("dietary")),
                        list(rs.getString("allergens"))
                ));
            }
        }

        return new ArrayList<>(categories.values());
    }

    // null when the dish has no nutrition fact row (the LEFT JOIN left those columns NULL)
    private static Nutrition nutrition(ResultSet rs) throws SQLException {
        if (rs.getString("serving_size") == null)
            return null;

        return new Nutrition(
                rs.getString("serving_size"),
                rs.getBigDecimal("calories"),
                rs.getBigDecimal("protein_g"),
                rs.getBigDecimal("carbohydrates_g"),
                rs.getBigDecimal("fat_g"),
                rs.getBigDecimal("sodium_mg")
        );
    }


    // isOpen: the owner is taking orders (is_open), and the posted hours don't have it closed right now
    private static RestaurantSummary summary(ResultSet rs, List<String> matchingItems, Set<Long> closedByHours)
            throws SQLException {

        boolean isOpen = rs.getBoolean("is_open") && !closedByHours.contains(rs.getLong("restaurant_id"));

        return new RestaurantSummary(
                rs.getLong("restaurant_id"),
                rs.getString("name"),
                rs.getString("description"),
                rs.getString("phone"),
                rs.getString("street_address"),
                rs.getString("city"),
                rs.getString("state"),
                rs.getString("postal_code"),
                rs.getDouble("lat"),
                rs.getDouble("lng"),
                rs.getObject("price_level", Integer.class),
                isOpen,
                list(rs.getString("cuisines")),
                matchingItems
        );
    }

    // undoes GROUP_CONCAT, returns an empty list when joined is null
    private static List<String> list(String joined) {
        return joined == null ? List.of() : List.of(joined.split("\\|"));
    }
}
