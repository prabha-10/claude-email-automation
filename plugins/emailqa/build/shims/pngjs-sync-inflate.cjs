"use strict";
// Replaces pngjs/lib/sync-inflate.js in the bundle (see build.mjs).
//
// pngjs 7 makes its own Inflate class with `zlib.Inflate.call(this, opts)`. On Node versions where
// zlib.Inflate is an ES class (Node 27 and later), that call throws "Class constructor Inflate cannot be
// invoked without 'new'", so every PNG.sync.read failed. parser-sync.js only needs inflateSync(buffer,
// { chunkSize, maxLength }): inflate the image data and keep at most maxLength bytes. zlib.inflateSync does
// the same on every Node version.

const zlib = require("zlib");

function inflateSync(buffer, opts) {
  const options = {};
  if (opts && opts.chunkSize) options.chunkSize = Math.max(opts.chunkSize, zlib.constants.Z_MIN_CHUNK);
  const out = zlib.inflateSync(buffer, options);
  return opts && opts.maxLength != null && out.length > opts.maxLength ? out.subarray(0, opts.maxLength) : out;
}

module.exports = exports = inflateSync;
exports.inflateSync = inflateSync;
