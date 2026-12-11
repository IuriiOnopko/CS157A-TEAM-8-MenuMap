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

@WebServlet("/api/admin/change")
public class StatusChangeServlet extends HttpServlet {

    private static final String DELETE_USER = "DELETE FROM user_account WHERE user_id = ?";

    private static final String DELETE_BUS = "DELETE FROM business_owner WHERE user_id = ?";

    private static final String DELETE_CUST = "DELETE FROM customer WHERE user_id = ?";

    private static final String CHANGE_STATUS = "UPDATE user_account SET account_status = 'SUSPENDED' WHERE user_id = ?";

    private static final String SHOW_USERS = "SELECT user_id, name, account_status, account_type, email, phone_number FROM user_account WHERE account_type <> 'ADMINISTRATOR'";

    private static final String CHANGE_STATUS_ACTIVATE = "UPDATE user_account SET account_status = 'ACTIVE' WHERE user_id = ?";

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        resp.setContentType("application/json");
        resp.setCharacterEncoding("UTF-8");

        String action = req.getParameter("action");
        int userID = Integer.parseInt(req.getParameter("user_id"));

        try (Connection connection = Database.getConnection()) {

            PreparedStatement ps = Database.prepare(connection, SHOW_USERS);
            ResultSet rs = ps.executeQuery();

            rs.next();
            String Acc_Type = rs.getString("account_type");

            if (action.equals("suspend")) {
                Database.update(connection, CHANGE_STATUS, userID);
            } else if (action.equals("delete")) {
                if (Acc_Type.equals("CUSTOMER")) {
                    Database.update(connection, DELETE_CUST, userID);
                    Database.update(connection, DELETE_USER, userID);
                } else {
                    Database.update(connection, DELETE_BUS, userID);
                    Database.update(connection, DELETE_USER, userID);
                }
            } else if (action.equals("activate")) {
                Database.update(connection, CHANGE_STATUS_ACTIVATE, userID);
            }

        } catch (Exception e) {
            e.printStackTrace();
            resp.setStatus(500);
            resp.getWriter().write("{\"error\": \"Did not work\"}");
        }
    }

    record Users(int user_id, String name, String account_status, String account_type, String email,
            String phone_number) {
    }

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        resp.setContentType("application/json");
        resp.setCharacterEncoding("UTF-8");

        List<Users> user = new ArrayList<>();

        try (Connection connection = Database.getConnection();
                PreparedStatement ps = Database.prepare(connection, SHOW_USERS);
                ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                user.add(new Users(rs.getInt("user_id"), rs.getString("name"), rs.getString("account_status"),
                        rs.getString("account_type"), rs.getString("email"), rs.getString("phone_number")));
            }

            Json.write(resp, 200, user);
        } catch (Exception e) {
            e.printStackTrace();
            resp.setStatus(500);
            resp.getWriter().write("{\"error\": \"Did not work\"}");
        }
    }
}
