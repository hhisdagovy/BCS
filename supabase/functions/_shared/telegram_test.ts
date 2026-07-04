import { assertEquals } from "jsr:@std/assert";

import { getChannelChatIds, SUPPORTED_TICKERS } from "./telegram.ts";

Deno.test("SUPPORTED_TICKERS stays aligned to the six BCS channels", () => {
  assertEquals(SUPPORTED_TICKERS, ["SPY", "TSLA", "META", "AAPL", "NVDA", "AMZN"]);
});

Deno.test("getChannelChatIds returns numeric ids and empty strings for unset channels", () => {
  const previous = new Map<string, string | undefined>();
  for (const ticker of SUPPORTED_TICKERS) {
    const key = `TELEGRAM_CHAT_ID_${ticker}`;
    previous.set(key, Deno.env.get(key));
    Deno.env.delete(key);
  }

  try {
    Deno.env.set("TELEGRAM_CHAT_ID_SPY", "-1001111111111");
    Deno.env.set("TELEGRAM_CHAT_ID_NVDA", " -1002222222222 ");
    const ids = getChannelChatIds();
    assertEquals(ids.SPY, "-1001111111111");
    assertEquals(ids.NVDA, "-1002222222222");
    assertEquals(ids.TSLA, "");
  } finally {
    for (const [key, value] of previous) {
      if (value == null) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
