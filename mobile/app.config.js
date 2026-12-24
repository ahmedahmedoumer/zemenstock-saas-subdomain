const app = require("./app.json");

module.exports = () => {
  const profile = process.env.EAS_BUILD_PROFILE ?? "";
  const productionBuild = profile === "production" || profile === "preview";
  return {
    ...app.expo,
    android: {
      ...app.expo.android,
      // Local Expo Go still talks to Metro over HTTP. Store builds use HTTPS only.
      usesCleartextTraffic: !productionBuild,
    },
  };
};
