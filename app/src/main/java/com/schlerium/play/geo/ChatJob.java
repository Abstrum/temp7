package com.schlerium.play.geo;
import android.app.job.*;
import android.content.*;
import java.io.*;
import javax.net.ssl.*;
import org.json.JSONObject;

/** Runs about every 15 minutes, even with the app closed, and looks for new chat messages. */
public class ChatJob extends JobService {
  static final String TOPIC = "schlerium/pickland1/g/";

  static void schedule(Context c) {
    JobScheduler s = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    if (s.getPendingJob(1) != null) return;
    s.schedule(new JobInfo.Builder(1, new ComponentName(c, ChatJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60 * 1000L).setPersisted(true).build());
  }

  @Override public boolean onStartJob(final JobParameters job) {
    new Thread(() -> {
      try { check(); } catch (Exception e) { /* offline or server down: try next time */ }
      jobFinished(job, false);
    }).start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters job) { return false; }

  /** A tiny MQTT reader: connect, subscribe, read the kept messages, leave. */
  void check() throws IOException {
    int count = 0; long newest = 0; String who = "", text = "";
    try (SSLSocket s = (SSLSocket) SSLSocketFactory.getDefault().createSocket("broker.emqx.io", 8883)) {
      SSLParameters p = s.getSSLParameters();
      p.setEndpointIdentificationAlgorithm("HTTPS");
      s.setSSLParameters(p);
      s.setSoTimeout(4000);
      DataInputStream in = new DataInputStream(new BufferedInputStream(s.getInputStream()));
      OutputStream out = s.getOutputStream();

      ByteArrayOutputStream b = new ByteArrayOutputStream();
      DataOutputStream d = new DataOutputStream(b);
      d.writeUTF("MQTT"); d.writeByte(4); d.writeByte(2); d.writeShort(60);
      d.writeUTF("pl" + Long.toString(System.nanoTime(), 36));
      packet(out, 0x10, b.toByteArray());
      b.reset();
      d.writeShort(1); d.writeUTF(TOPIC + "+"); d.writeByte(0);
      packet(out, 0x82, b.toByteArray());

      long end = System.currentTimeMillis() + 20000;
      try {
        while (System.currentTimeMillis() < end) {
          int type = in.readUnsignedByte(), len = 0, shift = 0, n;
          do { n = in.readUnsignedByte(); len |= (n & 127) << shift; shift += 7; } while ((n & 128) != 0 && shift < 28);
          if (len > 100000) break;
          byte[] body = new byte[len];
          in.readFully(body);
          if (type >> 4 != 3) continue;
          DataInputStream m = new DataInputStream(new ByteArrayInputStream(body));
          String topic = m.readUTF();
          if ((type & 6) != 0) m.readShort();
          byte[] payload = new byte[m.available()];
          m.readFully(payload);
          if (!topic.startsWith(TOPIC)) continue;
          String id = topic.substring(TOPIC.length());
          try {
            JSONObject o = new JSONObject(new String(payload, "UTF-8"));
            if (!Notify.fresh(this, id)) continue;
            count++;
            long t = Long.parseLong(id.split("-")[0]);
            if (t > newest) { newest = t; who = o.getString("n"); text = o.getString("x"); }
          } catch (Exception bad) { /* skip a broken message */ }
        }
      } catch (java.net.SocketTimeoutException done) { /* nothing more to read */ }
    }
    if (count > 0) Notify.show(this, count > 1 ? who + " (+" + (count - 1) + " more)" : who, text);
  }

  static void packet(OutputStream out, int type, byte[] body) throws IOException {
    ByteArrayOutputStream p = new ByteArrayOutputStream();
    p.write(type);
    int len = body.length;
    do { int n = len % 128; len /= 128; p.write(len > 0 ? n | 128 : n); } while (len > 0);
    p.write(body);
    out.write(p.toByteArray());
    out.flush();
  }
}
