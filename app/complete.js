const { navigation, spoken } = require("./commands");
const { numberCommand } = require("./controls/numbers");
const { finished } = require("./turkish");

// Are these words a whole built-in command, so Opensky can act after a short
// pause? This only decides how long to wait. It never runs anything.
// “Click” can go on with “the second tab”, and typed words or a pressed key
// may be only the start. Those wait, and so does anything for the AI.
function complete(text, shortcuts, language) {
  if (["show", "hide"].includes(numberCommand(text, false, language)))
    return true;
  const step = shortcuts.peek(text, language);
  if (
    ["scroll", "open", "copy_region", "program", "site", "system"].includes(
      step?.action,
    )
  )
    return true;
  if (step?.action === "press")
    return navigation(step) || !/^press\b/.test(spoken(text));
  // Turkish puts the verb last, so its sentences show where they end.
  return (
    ["auto", "tr"].includes(language ?? "auto") && finished(text) && "sentence"
  );
}
module.exports = { complete };
