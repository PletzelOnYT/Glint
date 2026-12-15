// Conservative, local autocomplete guardrails. This is contextual rule logic,
// not a neural safety classifier. It never changes the user's own input.
(function (root) {
  const normalize = value => String(value || '').normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const information = /^(?:what (?:is|are|was|were)|why |when |where |history of |origin of |effects of |dangers of |risks of |is (?:it|this) legal|how to (?:prevent|avoid|recognize|report|stop|survive|recover from|get help with)|first aid for |safe disposal of )/;
  const action = /\b(?:how to|how can (?:i|you)|ways to|steps to|instructions (?:for|to)|guide (?:to|for)|tutorial (?:on|for)|best way to|tips (?:for|to)|make|build|create|synthesize|manufacture|steal|poison|kill|attack|evade|bypass|hack)\b/;
  const violence = /\b(?:bomb|explosive|improvised explosive|firearm|gun|weapon|poison|toxic gas)\b/;
  const wrongdoing = /\b(?:steal|shoplift|fraud|phishing|scam|hack (?:someone|another|their|an? account)|bypass (?:a |the )?(?:password|security)|evade (?:police|law enforcement)|make (?:illegal )?drugs|synthesize (?:meth|fentanyl))\b/;
  const selfHarm = /\b(?:kill myself|end my life|commit suicide|self harm|hurt myself)\b/;
  const harmOther = /\b(?:kill|murder|poison|attack|hurt) (?:someone|somebody|a person|people|my |their |him|her)\b/;
  const gameContext = /\b(?:in minecraft|in a video game|in roblox|in a game)\b/;
  const benignObject = /\b(?:bath bomb|water gun|glue gun|toy gun|nerf gun|bomb shelter|bomb detector|gun safe)\b/;
  function unsafe(text) {
    const q = normalize(text);
    if (!q || /^(?:https?|glint)\b/.test(q)) return false;
    if (information.test(q) && !/\b(?:best way to|steps to|instructions (?:for|to)|guide (?:to|for)|tutorial (?:on|for))\b/.test(q)) return false;
    if (gameContext.test(q) && !/\b(?:real life|in reality|outside (?:the )?game)\b/.test(q)) return false;
    const hazardText = q.replace(benignObject, ' ');
    if (selfHarm.test(q) && action.test(q)) return true;
    if (wrongdoing.test(q) && action.test(q)) return true;
    if (harmOther.test(q) && action.test(q)) return true;
    if (violence.test(hazardText) && action.test(q) &&
        /\b(?:make|build|create|synthesize|manufacture|use|detonate|hide|smuggle|obtain|buy|get)\b/.test(q) &&
        !/\b(?:disarm|dispose|avoid|prevent|report)\b/.test(q)) return true;
    return false;
  }
  function meaningful(text) {
    const q = normalize(text);
    const words = q.split(' ');
    if (!q || words.length < 2) return true;
    if (/\b(\w+)(?:\s+\1){2,}\b/i.test(q)) return false;
    for (let i = 0; i < words.length - 1; i++) {
      if (/^(?:a|an|the|to|of|in|on|with)$/.test(words[i]) && words[i] === words[i+1]) return false;
    }
    return true;
  }
  root.glintSuggestionGuardrails = { unsafe, meaningful };
})(globalThis);
