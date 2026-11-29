// Live captions relay, shared by the speaker page and the phone page.
//
// The speaker page publishes the captions as one small JSON message; the phone page listens.
// Three free public MQTT brokers carry the same message, so the captions keep going if one is down.
// Messages are "retained": a phone that opens the page late gets the latest captions at once.
// Nothing here is secret: anyone who reads this file could post to the topic. The phone page only
// ever shows the text as text, so the worst case is wrong captions, never code running on a phone.
(function () {
  "use strict";

  var BROKERS = [
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://broker.emqx.io:8084/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
  ];
  var TOPIC = "echostem-compass/live-aa213801d414";

  // onStatus(connected, total) runs whenever a broker connects or drops.
  // onMessage(text), when given, makes this a listener.
  function connect(onStatus, onMessage) {
    var clients = BROKERS.map(function (url) {
      var c = mqtt.connect(url, { connectTimeout: 8000, reconnectPeriod: 3000, keepalive: 30 });
      c.on("connect", function () {
        if (onMessage) c.subscribe(TOPIC);
        report();
      });
      c.on("close", report);
      c.on("offline", report);
      c.on("error", function () {});
      if (onMessage) c.on("message", function (_topic, payload) { onMessage(payload.toString()); });
      return c;
    });
    function connected() {
      return clients.filter(function (c) { return c.connected; }).length;
    }
    function report() { onStatus(connected(), clients.length); }
    return {
      publish: function (text) {
        clients.forEach(function (c) {
          if (c.connected) c.publish(TOPIC, text, { retain: true, qos: 0 });
        });
      },
      connected: connected,
    };
  }

  // Check a message before using it: it comes from a public broker.
  function parse(text) {
    var m;
    try { m = JSON.parse(text); } catch (e) { return null; }
    if (!m || m.v !== 1 || typeof m.id !== "string" || typeof m.seq !== "number" || typeof m.t !== "number") return null;
    var lines = Array.isArray(m.lines) ? m.lines : [];
    lines = lines.filter(function (l) {
      return l && typeof l.i === "number" && typeof l.text === "string";
    }).slice(-200).map(function (l) { return { i: l.i, text: l.text.slice(0, 1000) }; });
    return {
      id: m.id.slice(0, 40),
      seq: m.seq,
      t: m.t,
      live: m.live === true,
      lines: lines,
      interim: typeof m.interim === "string" ? m.interim.slice(0, 1000) : "",
    };
  }

  window.CompassRelay = { connect: connect, parse: parse, TOPIC: TOPIC };
})();
