package com.menumap.api;

import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

//import org.mindrot.jbcrypt.BCrypt;

import com.menumap.db.Database;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@WebServlet("/api/business/login")
public class BusinessLoginServlet extends HttpServlet {

    private static final String GET_USER = "SELECT password_hash, user_id, account_type, account_status FROM user_account WHERE ? = email";

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        resp.setContentType("application/json");
        resp.setCharacterEncoding("UTF-8");
        String email = req.getParameter("email");
        String pass = req.getParameter("pass");

        try (Connection connection = Database.getConnection();
                PreparedStatement ps = Database.prepare(connection, GET_USER, email);
                ResultSet rs = ps.executeQuery()) {

            boolean businessExists = false;

            if (rs.next()) {
                String passStored = rs.getString("password_hash");
                String accountType = rs.getString("account_type");
                String status = rs.getString("account_status");

                // BCrypt.checkpw(pass, passStored)

                if (pass.equals(passStored) && accountType.equals("BUSINESS_OWNER") && status.equals("ACTIVE")) {
                    businessExists = true;
                    int id = rs.getInt("user_id");
                    req.getSession().setAttribute("userId", id);
                }
            }

            if (businessExists) {
                resp.setStatus(201);
                resp.getWriter().write("{\"ok\": true}");
            } else {
                resp.setStatus(401);
                resp.getWriter().write("{\"error\": \"Incorrect Login\"}");
            }

        } catch (Exception e) {
            e.printStackTrace();
            resp.setStatus(500);
            resp.getWriter().write("{\"error\": \"Login did not work\"}");
        }

    }
}
