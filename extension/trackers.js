// Domains blocked at every diet level (analytics, ads, session replay, tag managers).
self.PD_TRACKERS = [
  "google-analytics.com", "googletagmanager.com", "googletagservices.com", "doubleclick.net",
  "googlesyndication.com", "adservice.google.com", "connect.facebook.net", "facebook.net",
  "hotjar.com", "hotjar.io", "segment.io", "segment.com", "mixpanel.com", "amplitude.com",
  "fullstory.com", "clarity.ms", "criteo.com", "criteo.net", "taboola.com", "outbrain.com",
  "scorecardresearch.com", "quantserve.com", "adsrvr.org", "rubiconproject.com", "pubmatic.com",
  "openx.net", "adnxs.com", "casalemedia.com", "amazon-adsystem.com", "moatads.com",
  "chartbeat.com", "chartbeat.net", "newrelic.com", "nr-data.net", "optimizely.com",
  "analytics.tiktok.com", "snap.licdn.com", "ads-twitter.com", "bat.bing.com", "mc.yandex.ru",
  "mgid.com", "revcontent.com", "zemanta.com", "adform.net", "smartadserver.com", "teads.tv",
  "33across.com", "bidswitch.net", "sharethrough.com", "contextweb.com", "media.net",
  "yieldmo.com", "krxd.net", "demdex.net", "omtrdc.net", "everesttech.net", "bluekai.com",
  "tr.snapchat.com", "px.ads.linkedin.com", "pagead2.googlesyndication.com", "cdn.mxpnl.com",
  "ml314.com", "adsymptotic.com", "tapad.com", "rlcdn.com", "agkn.com", "pingdom.net",
  "trackers-demo.com" // used by the local test pages
];

// Common library CDNs that Standard level keeps, because many sites cannot render without them.
self.PD_LIB_CDNS = [
  "cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com", "ajax.googleapis.com",
  "code.jquery.com", "stackpath.bootstrapcdn.com", "maxcdn.bootstrapcdn.com", "cdn.ampproject.org"
];
