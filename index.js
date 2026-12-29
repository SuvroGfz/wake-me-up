// App entry point.
// Android can start the app without any screen to deliver a location update.
// expo-router only loads app/_layout.tsx when a screen renders, so background
// handlers must be registered here, before the router.
import './background/locationTask';
import './background/geofenceTask';
import './background/notificationEvents';
import 'expo-router/entry';
