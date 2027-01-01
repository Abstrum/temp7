package com.schlerium.play.geo;
import android.app.*;
import android.content.*;
import android.os.Build;
import java.util.*;

/** Shows global chat notifications, once per message. */
public class Notify {
  /** Remembers the message; returns true if it is new and under an hour old. */
  static synchronized boolean fresh(Context c, String id) {
    SharedPreferences p = c.getSharedPreferences("chat", Context.MODE_PRIVATE);
    Set<String> seen = new HashSet<>();
    for (String s : p.getStringSet("seen", new HashSet<String>())) if (young(s)) seen.add(s);
    boolean isNew = young(id) && seen.add(id);
    p.edit().putStringSet("seen", seen).apply();
    return isNew;
  }
  static boolean young(String id) {
    try { return System.currentTimeMillis() - Long.parseLong(id.split("-")[0]) < 3600000L; }
    catch (Exception e) { return false; }
  }
  static void show(Context c, String title, String text) {
    NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    Notification.Builder b;
    if (Build.VERSION.SDK_INT >= 26) {
      m.createNotificationChannel(new NotificationChannel("chat", "Global chat", NotificationManager.IMPORTANCE_DEFAULT));
      b = new Notification.Builder(c, "chat");
    } else b = new Notification.Builder(c);
    Intent i = new Intent(c, MainActivity.class).putExtra("chat", true)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    m.notify(1, b.setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle(title).setContentText(text)
        .setAutoCancel(true)
        .setContentIntent(PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
        .build());
  }
}
