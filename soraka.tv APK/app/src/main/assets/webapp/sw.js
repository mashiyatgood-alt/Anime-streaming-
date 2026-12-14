/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-8d0d8005'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "ff8e2bb2f909735649dd7ae564192635"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3dfe61dd18b902b4302a20b69bad1e93"
  }, {
    "url": "pwa-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "index.html",
    "revision": "ba436cfb294a26a6ecadcfe339c052ed"
  }, {
    "url": "icon.svg",
    "revision": "f3d5b522aa1a0877a1d6e0cecbe82b25"
  }, {
    "url": "favicon.ico",
    "revision": "fcf28257c438f96e88ae15fa820958da"
  }, {
    "url": "favicon-32x32.png",
    "revision": "9d8941651bd907d42fc25396a2ac9056"
  }, {
    "url": "favicon-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "81a2ea3bbd0439056483359d7250d9c3"
  }, {
    "url": "src/assets/soraka-brand-logo.png",
    "revision": "d5f8ce1fea9e11747da40f1b30836ec6"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/soraka-brand-logo-DVU1k8Fz.png",
    "revision": null
  }, {
    "url": "assets/index-CyRyh9hb.js",
    "revision": null
  }, {
    "url": "assets/index-BDhK5Q72.css",
    "revision": null
  }, {
    "url": "assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png",
    "revision": null
  }, {
    "url": "assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png",
    "revision": null
  }, {
    "url": "assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png",
    "revision": null
  }, {
    "url": "assets/aistudio/file_000000004b28820894aceba859d6990d_2284d123.png",
    "revision": null
  }, {
    "url": "assets/aistudio/cf62c95fbc8e84bd60b36a0b07b4c258_c7167780.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261213-165742_e6a80a22.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261213-163151_3dcec123.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261213-141811_e17bb4e1.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261213-141801_c181ec70.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261213-141227_3f8ebe7a.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261213-135932_90f8b047.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261212-172736_60927e78.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261212-144814_26528820.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261210-143335_34404406.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261210-143327_29fb39ff.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261208-193131_cd140312.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261208-175840_378f1b57.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261208-175831_69e6b38a.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261208-175056_4e43671b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261205-154036_daed3c6e.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261205-153800_c999162b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261205-153621_8f5834d1.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261205-153555_501ddb1d.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261204-160242_8f9b3e3a.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261204-151007_01d001b7.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261204-145919_869cc30e.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261204-145850_fc1b21fe.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-172911_5c424e62.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-152525_c9d3e51b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-133515_1cda580b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-133437_315fdf63.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-133323_54123ad2.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-133257_d38b0c95.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-003322_514d32fc.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-003311_56fdbcb2.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-003304_9d03cc88.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-003051_02989e56.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002943_6d57e5a8.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002630_ad986a06.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002623_570bb435.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002617_d74bf8d3.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002614_45f651ee.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002609_db637203.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002553_a59300fd.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002542_9ee13792.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002531_5796e83d.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002413_b333297a.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002312_5e74f5ef.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002305_ef60f777.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002253_728b6b2b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002136_d47b15fa.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002125_9725403a.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261203-002059_99f0a0bc.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261202-181137_2b188fa8.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Screenshot_20261202-135310_55cfa199.png",
    "revision": null
  }, {
    "url": "assets/aistudio/50753778dfcee2d9e0f0234a42dc8ae3abe2da78d5c33072ac8887299e21d368_2284d123.png",
    "revision": null
  }, {
    "url": "assets/aistudio/37d48c91be91916a7deb0462aa3a405e_922331d1.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "81a2ea3bbd0439056483359d7250d9c3"
  }, {
    "url": "favicon-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "favicon-32x32.png",
    "revision": "9d8941651bd907d42fc25396a2ac9056"
  }, {
    "url": "favicon.ico",
    "revision": "fcf28257c438f96e88ae15fa820958da"
  }, {
    "url": "pwa-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3dfe61dd18b902b4302a20b69bad1e93"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "ff8e2bb2f909735649dd7ae564192635"
  }, {
    "url": "manifest.webmanifest",
    "revision": "328fbd47455a1c24dd5b390b93ebdf10"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^\/api\/(home-feed|manga-feed|schedule)/i, new workbox.NetworkFirst({
    "cacheName": "soraka-feeds-cache",
    "networkTimeoutSeconds": 5,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 21600
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^\/api\/manga\/image/i, new workbox.CacheFirst({
    "cacheName": "soraka-manga-pages-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 200,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^\/(assets|src\/assets)\/.*/i, new workbox.CacheFirst({
    "cacheName": "soraka-static-assets-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 60,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
