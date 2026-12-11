#pragma once

// Copy this file to `secrets.h` (which is gitignored) and populate real credentials.
// NEVER commit real Wi-Fi passwords or device API keys into version control.

#define WIFI_SSID      "YOUR_WIFI_SSID"
#define WIFI_PASSWORD  "YOUR_WIFI_PASSWORD"

// Use HTTPS in production deployments (e.g., https://draincast-backend.onrender.com)
#define API_BASE_URL   "https://your-draincast-backend.onrender.com"

// Register device in DRAINCAST AI -> Settings -> Register ESP32 Sensor Node
#define DEVICE_ID      "DRAIN-ESP32-001"
#define DEVICE_API_KEY "PASTE_ONE_TIME_DEVICE_API_KEY_HERE"
