const http = require("http");
const url = require("url");

const PORT = 3000;

// TAC (Type Allocation Code) device database
const TAC_DATABASE = {
  "35674108": { brand: "Apple", model: "iPhone 14 Pro", os: "iOS 16", type: "Smartphone" },
  "35978501": { brand: "Apple", model: "iPhone 13", os: "iOS 15", type: "Smartphone" },
  "35221009": { brand: "Apple", model: "iPhone 12", os: "iOS 14", type: "Smartphone" },
  "35330710": { brand: "Samsung", model: "Galaxy S23 Ultra", os: "Android 13", type: "Smartphone" },
  "35902011": { brand: "Samsung", model: "Galaxy S22", os: "Android 12", type: "Smartphone" },
  "86751603": { brand: "Google", model: "Pixel 7 Pro", os: "Android 13", type: "Smartphone" },
  "35484212": { brand: "Google", model: "Pixel 6", os: "Android 12", type: "Smartphone" },
  "86452301": { brand: "Xiaomi", model: "Redmi Note 12", os: "Android 12", type: "Smartphone" },
  "35891504": { brand: "OnePlus", model: "OnePlus 11", os: "Android 13", type: "Smartphone" },
  "35609807": { brand: "Huawei", model: "P50 Pro", os: "HarmonyOS", type: "Smartphone" },
};

// Simulated report store
const reportStore = [];

// Luhn algorithm check
function luhnCheck(imei) {
  if (!/^\d{15}$/.test(imei)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = parseInt(imei[i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

function getDeviceInfo(imei) {
  const tac = imei.substring(0, 8);
  return TAC_DATABASE[tac] || { brand: "Unknown", model: "Generic Device", os: "Unknown", type: "Smartphone" };
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function json(res, statusCode, data) {
  cors(res);
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try { resolve(JSON.parse(body)); } catch { resolve({}); }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const path = parsed.pathname;
  const method = req.method;

  if (method === "OPTIONS") { cors(res); res.writeHead(204); res.end(); return; }

  // POST /api/validate - Validate IMEI
  if (method === "POST" && path === "/api/validate") {
    const body = await parseBody(req);
    const imei = (body.imei || "").replace(/[\s\-]/g, "");

    if (!imei) return json(res, 400, { error: "IMEI is required" });
    if (!/^\d+$/.test(imei)) return json(res, 400, { error: "IMEI must contain only digits" });
    if (imei.length !== 15) return json(res, 400, { error: `IMEI must be exactly 15 digits (got ${imei.length})` });
    if (!luhnCheck(imei)) return json(res, 400, { error: "Invalid IMEI — Luhn check failed. Please verify the number." });

    const device = getDeviceInfo(imei);
    const tac = imei.substring(0, 8);
    const snr = imei.substring(8, 14);
    const check = imei[14];

    return json(res, 200, {
      valid: true,
      imei,
      tac,
      snr,
      check,
      device,
      reportedStolen: reportStore.some(r => r.imei === imei),
      timestamp: new Date().toISOString(),
    });
  }

  // POST /api/report - File a report
  if (method === "POST" && path === "/api/report") {
    const body = await parseBody(req);
    const { imei, name, contact, description } = body;

    if (!imei || !luhnCheck(imei.replace(/[\s\-]/g, ""))) {
      return json(res, 400, { error: "Valid IMEI is required to file a report" });
    }
    if (!name || !contact) {
      return json(res, 400, { error: "Name and contact are required" });
    }

    const cleanImei = imei.replace(/[\s\-]/g, "");
    const reportId = "RPT-" + Date.now().toString(36).toUpperCase();
    const report = {
      reportId,
      imei: cleanImei,
      name,
      contact,
      description: description || "No description provided",
      status: "Filed",
      createdAt: new Date().toISOString(),
    };

    reportStore.push(report);
    return json(res, 201, { success: true, reportId, message: "Report filed successfully", report });
  }

  // GET /api/reports - List all reports
  if (method === "GET" && path === "/api/reports") {
    return json(res, 200, { total: reportStore.length, reports: reportStore });
  }

  // GET /api/status - Health check
  if (method === "GET" && path === "/api/status") {
    return json(res, 200, { status: "online", version: "1.0.0", reports: reportStore.length, uptime: process.uptime().toFixed(0) + "s" });
  }

  json(res, 404, { error: "Endpoint not found" });
});

server.listen(PORT, () => {
  console.log(`\n🛰  IMEI Trace Backend running on http://localhost:${PORT}`);
  console.log(`   POST /api/validate  — Validate IMEI`);
  console.log(`   POST /api/report    — File a stolen device report`);
  console.log(`   GET  /api/reports   — List all reports`);
  console.log(`   GET  /api/status    — Server health\n`);
});
