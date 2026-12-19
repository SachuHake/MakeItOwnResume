/* If the page ever arrives over plain http:// (a network in between, an old bookmark), move to https:// at once,
   before anything can be typed. Your own computer (localhost) and the Android app's built-in page are left alone. */
(function () {
  var h = location.hostname;
  if (location.protocol === 'http:' && h !== 'localhost' && h !== '127.0.0.1' && h !== '[::1]' && !/^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h)) {
    location.replace('https://' + location.host + location.pathname + location.search + location.hash);
  }
})();
