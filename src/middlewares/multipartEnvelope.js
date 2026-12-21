const { Transform } = require("node:stream");
const AppError = require("../utils/AppError");

const tooLarge = () => new AppError("Multipart request is too large.", 413);

function multipartLimits(maxBytes, partLimits) {
  return (req) => {
    const length = req.headers["content-length"];
    if (length !== undefined && Number(length) > maxBytes) throw tooLarge();
    return partLimits;
  };
}

function multipartStream(maxBytes) {
  return (req, parser) => {
    let received = 0;
    const meter = new Transform({
      transform(chunk, _encoding, next) {
        received += chunk.length;
        if (received > maxBytes) return next(tooLarge());
        return next(null, chunk);
      },
    });

    function detach() {
      req.unpipe(meter);
      meter.unpipe(parser);
      meter.destroy();
      req.off("close", onRequestClose);
    }
    function onRequestClose() {
      if (!req.readableEnded) detach();
    }
    req.once("close", onRequestClose);
    meter.once("error", (error) => {
      detach();
      // Multer owns abort cleanup and passes this error to the API error handler.
      parser.destroy(error);
    });
    parser.once("error", detach);
    parser.once("close", detach);
    req.pipe(meter).pipe(parser);
  };
}

module.exports = { multipartLimits, multipartStream };
