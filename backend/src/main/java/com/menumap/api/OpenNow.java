package com.menumap.api;

import com.menumap.db.Database;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Which restaurants their posted weekly hours (restaurant_hours) have closed right now.
 *
 * A restaurant is open when its owner is taking orders (restaurant.is_open) AND its hours are operational. 
 * A day with no hours posted doesn't close it, since not every restaurant lists them.
 * opens_at and closes_at are TIME values, which carry no time zone: "11:00" just means 11:00 at the
 * restaurant. Every restaurant on MenuMap is in California, so the current time is taken in Pacific time.
 * 
 * Might be a problem in further expansion.
 */
final class OpenNow {

    static final ZoneId ZONE = ZoneId.of("America/Los_Angeles");

    // one day's posted hours (opens and closes are null on a closed day)
    record Day(
            LocalTime opens,
            LocalTime closes,
            boolean isClosed
    ) {}

    // today's and yesterday's rows. Yesterday's matter when its hours run past midnight
    private static final String HOURS_SQL =
            "SELECT restaurant_id, weekday, opens_at, closes_at, is_closed "
            + "FROM restaurant_hours "
            + "WHERE weekday IN (?, ?)";

    private OpenNow() {}

    // The ids of the restaurants whose posted hours have them closed at this moment.
    static Set<Long> closedByHours(Connection conn) throws SQLException {
        ZonedDateTime now = ZonedDateTime.now(ZONE);
        String today = now.getDayOfWeek().name(); // MONDAY..SUNDAY, like the weekday ENUM
        String yesterday = now.minusDays(1).getDayOfWeek().name();

        Map<Long, Day> todays = new HashMap<>();
        Map<Long, Day> yesterdays = new HashMap<>();

        try (PreparedStatement ps = Database.prepare(conn, HOURS_SQL, today, yesterday);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                Day day = new Day(
                        rs.getObject("opens_at", LocalTime.class),
                        rs.getObject("closes_at", LocalTime.class),
                        rs.getBoolean("is_closed")
                );

                if (rs.getString("weekday").equals(today))
                    todays.put(rs.getLong("restaurant_id"), day);
                else
                    yesterdays.put(rs.getLong("restaurant_id"), day);
            }
        }

        // only a restaurant with hours posted for today can be closed by them
        Set<Long> closed = new HashSet<>();

        for (Map.Entry<Long, Day> entry : todays.entrySet()) {
            Long id = entry.getKey();

            if (!isOpenAt(now.toLocalTime(), entry.getValue(), yesterdays.get(id)))
                closed.add(id);
        }

        return closed;
    }

    /** Whether today's hours (never null) and yesterday's (null if not posted) have it open at this time. */
    static boolean isOpenAt(LocalTime time, Day today, Day yesterday) {
        // still open from last night, when yesterday's hours ran past midnight 
        if (runsPastMidnight(yesterday) && time.isBefore(yesterday.closes()))
            return true;

        if (today.isClosed())
            return false;

        // the times weren't filled in, so there is nothing to go by
        if (today.opens() == null || today.closes() == null)
            return true;

        // the same opening and closing time: open around the clock
        if (today.opens().equals(today.closes()))
            return true;

        // an ordinary day, like 11:00 to 22:00
        if (today.opens().isBefore(today.closes()))
            return !time.isBefore(today.opens()) && time.isBefore(today.closes());

        // runs past midnight, like 18:00 to 02:00. The part after midnight is checked tomorrow, as "last night"
        return !time.isBefore(today.opens());
    }

    // edgecase consideration, when operational hours include midnight
    private static boolean runsPastMidnight(Day day) {
        return day != null
                && !day.isClosed()
                && day.opens() != null
                && day.closes() != null
                && day.closes().isBefore(day.opens());
    }
}
