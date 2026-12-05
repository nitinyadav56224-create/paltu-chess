package com.nitin.paltuchess
import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream

class MainActivity : Activity() {
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val wv = WebView(this)
        wv.settings.javaScriptEnabled = true
        wv.settings.domStorageEnabled = true
        wv.settings.allowFileAccessFromFileURLs = true
        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val url = request?.url?.toString() ?: return null
                if (url.startsWith("https://appassets.androidplatform.net/")) {
                    val path = url.removePrefix("https://appassets.androidplatform.net/").ifEmpty { "index.html" }
                    val mime = when {
                        path.endsWith(".js") -> "application/javascript"
                        path.endsWith(".css") -> "text/css"
                        else -> "text/html"
                    }
                    return try {
                        val stream = assets.open("www/$path")
                        WebResourceResponse(mime, "UTF-8", stream)
                    } catch (e: Exception) { null }
                }
                return null
            }
        }
        wv.loadUrl("https://appassets.androidplatform.net/index.html")
        setContentView(wv)
    }
}
