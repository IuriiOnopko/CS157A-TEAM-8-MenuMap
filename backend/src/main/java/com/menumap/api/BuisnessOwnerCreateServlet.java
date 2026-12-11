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

@WebServlet("/api/business/register")
public class BuisnessOwnerCreateServlet extends HttpServlet {

    private static final String GET_MAX = "SELECT MAX(user_id) AS id FROM user_account";

    private static final String GET_REST = "SELECT restaurant_id, name FROM restaurant WHERE restaurant_id NOT IN (SELECT restaurant_id FROM owns_restaurant)";

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        resp.setContentType("application/json");
        resp.setCharacterEncoding("UTF-8");

        String email = req.getParameter("email");
        String pass = req.getParameter("pass");
        String phoneNum = req.getParameter("phoneNum");
        String name = req.getParameter("name");
        String rest_id = req.getParameter("restaurant_id");

        try (Connection connection = Database.getConnection()) {

            PreparedStatement ps = Database.prepare(connection, GET_MAX);
            ResultSet rs = ps.executeQuery();

            rs.next();
            int max_id = rs.getInt("id") + 1;

            Long admin_id = CurrentUser.id(req);

            String insertBusAcc_Sql = "INSERT INTO user_account (user_id, email, password_hash, phone_number, "
                    + "name, account_type, account_status, created_at, updated_at) VALUES"
                    + "(?, ?, ?, ?, ?, 'BUSINESS_OWNER', 'ACTIVE', NOW(), NOW())";

            String ADD_OWNS_REST = "INSERT INTO owns_restaurant (restaurant_id, business_owner_id, assigned_by_admin_id, assigned_at) VALUES"
                    + " (?, ?, ?, NOW())";

            String insert_to_owner = "INSERT INTO business_owner (user_id, created_by_admin_id) VALUES (?, ?)";

            if (email != null && pass != null && phoneNum != null && name != null) {
                Database.update(connection, insertBusAcc_Sql, max_id, email, pass, phoneNum, name);
                Database.update(connection, insert_to_owner, max_id, admin_id);
                Database.update(connection, ADD_OWNS_REST, rest_id, max_id, admin_id);
            }

        } catch (Exception e) {
            e.printStackTrace();
            resp.setStatus(500);
            resp.getWriter().write("{\"error\": \"Account Could NOT be MADE\"}");
        }
    }

    record Rest(int restaurant_id, String name) {
    }

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        resp.setContentType("application/json");
        resp.setCharacterEncoding("UTF-8");

        List<Rest> rests = new ArrayList<>();

        try (Connection connection = Database.getConnection();
                PreparedStatement ps = Database.prepare(connection, GET_REST);
                ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                rests.add(new Rest(rs.getInt("restaurant_id"), rs.getString("name")));
            }

            Json.write(resp, 200, rests);
        } catch (Exception e) {
            e.printStackTrace();
            resp.setStatus(500);
            resp.getWriter().write("{\"error\": \"Did not work\"}");
        }
    }
}
