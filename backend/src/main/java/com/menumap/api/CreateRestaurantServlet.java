package com.menumap.api;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

import com.google.gson.JsonObject;
import com.menumap.db.Database;
import com.google.gson.JsonParser;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@WebServlet("/api/admin/create/rest")
public class CreateRestaurantServlet extends HttpServlet {

    private static final String GET_MAX = "SELECT MAX(restaurant_id) AS id FROM restaurant";

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {

        String name = req.getParameter("name");
        String desc = req.getParameter("description");
        String phone = req.getParameter("phone");
        String street = req.getParameter("street_address");
        String city = req.getParameter("city");
        String state = req.getParameter("state");
        String postal_code = req.getParameter("postal_code");
        String price = req.getParameter("price_level");

        String url = "https://geocoding.geo.census.gov/geocoder/locations/address"
                + "?street=" + URLEncoder.encode(street, StandardCharsets.UTF_8)
                + "&city=" + URLEncoder.encode(city, StandardCharsets.UTF_8)
                + "&state=" + URLEncoder.encode(state, StandardCharsets.UTF_8)
                + "&zip=" + URLEncoder.encode(postal_code, StandardCharsets.UTF_8)
                + "&benchmark=Public_AR_Current&format=json";
        String json = new String(URI.create(url).toURL().openStream().readAllBytes());
        JsonObject c = JsonParser.parseString(json).getAsJsonObject()
                .getAsJsonObject("result").getAsJsonArray("addressMatches")
                .get(0).getAsJsonObject().getAsJsonObject("coordinates");
        double lng = c.get("x").getAsDouble();
        double lat = c.get("y").getAsDouble();

        try (Connection connection = Database.getConnection();
                PreparedStatement ps = Database.prepare(connection, GET_MAX);
                ResultSet rs = ps.executeQuery();) {

            rs.next();
            int max_id = rs.getInt("id") + 1;

            String add_rest = "INSERT INTO restaurant (restaurant_id, name, description, phone, street_address, city,"
                    + " state, postal_code, coordinates, price_level, is_active, is_open, created_at, updated_at) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, POINT(?, ?), ?, 1, 1, NOW(), NOW())";

            Database.update(connection, add_rest, max_id, name, desc, phone, street, city, state, postal_code, lng, lat,
                    price);

        } catch (Exception e) {
            e.printStackTrace();
            resp.setStatus(500);
            resp.getWriter().write("{\"error\": \"Did not work\"}");
        }
    }
}
