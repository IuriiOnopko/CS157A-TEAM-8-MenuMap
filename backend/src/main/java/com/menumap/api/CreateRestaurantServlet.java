package com.menumap.api;

import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;

import com.menumap.db.Database;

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
        String coord = "Get LATER";
        String price = req.getParameter("price_level");

        try (Connection connection = Database.getConnection();
                PreparedStatement ps = Database.prepare(connection, GET_MAX);
                ResultSet rs = ps.executeQuery();) {

            int max_id = rs.getInt("id") + 1;

            String add_rest = "INSERT INTO restaurant (restaurant_id, name, description, phone, street_address, city,"
                    + " state, postal_code, coordinates, price_level, is_active, is_open, created_at, updated_at) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, NOW(), NOW())";

            Database.update(connection, add_rest, max_id, name, desc, phone, street, city, state, postal_code, coord,
                    price);

        } catch (Exception e) {
            // TODO: handle exception
        }
    }
}
