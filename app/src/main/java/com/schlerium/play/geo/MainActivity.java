package com.schlerium.play.geo;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
public class MainActivity extends Activity {
  WebView w;
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    w = new WebView(this);
    w.getSettings().setJavaScriptEnabled(true);
    w.getSettings().setDomStorageEnabled(true);
    w.getSettings().setMediaPlaybackRequiresUserGesture(false);
    w.setWebChromeClient(new WebChromeClient());
    getWindow().setStatusBarColor(0xFF57C5F2);
    getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    getWindow().setNavigationBarColor(0xFF0B86A8);
    setContentView(w);
    w.addJavascriptInterface(new Bridge(), "Native");
    w.setWebViewClient(new WebViewClient() {
      @Override public void onPageFinished(WebView v, String url) { openChat(getIntent()); }
    });
    w.loadUrl("file:///android_asset/index.html");
    if (android.os.Build.VERSION.SDK_INT >= 33)
      requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
    ChatJob.schedule(this);
  }
  @Override protected void onNewIntent(android.content.Intent i) {
    super.onNewIntent(i);
    openChat(i);
  }
  void openChat(android.content.Intent i) {
    if (i != null && i.getBooleanExtra("chat", false)) {
      i.removeExtra("chat");
      w.evaluateJavascript("openChat()", null);
    }
  }
  class Bridge {
    @JavascriptInterface public void seen(String id) { Notify.fresh(MainActivity.this, id); }
    @JavascriptInterface public void alert(String id, String name, String text) {
      if (Notify.fresh(MainActivity.this, id)) Notify.show(MainActivity.this, name, text);
    }
  }
  @Override public void onBackPressed() {
    w.evaluateJavascript("back()", r -> { if (!"true".equals(r)) finish(); });
  }
}
