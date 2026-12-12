import assert from "node:assert/strict";
import test from "node:test";
import { buildMailto } from "../src/app/lib/mailDraft.ts";

test("desktop draft preserves the address separator and safely encodes aliases", () => {
  const link = new URL(buildMailto(" qa+scope@example.com ", "Scope & dates", "Question one.\nQuestion two?"));
  assert.equal(link.protocol, "mailto:");
  assert.equal(link.pathname, "qa%2Bscope@example.com");
  assert.equal(decodeURIComponent(link.pathname), "qa+scope@example.com");
  assert.equal(link.searchParams.get("subject"), "Scope & dates");
  assert.equal(link.searchParams.get("body"), "Question one.\r\nQuestion two?");
});

test("a blank optional recipient still opens a draft", () => {
  assert.equal(buildMailto("", "Brief", "Hi"), "mailto:?subject=Brief&body=Hi");
});

test("reserved characters remain in the intended field", () => {
  const link = new URL(buildMailto("qa&scope@example.com", "Brief", "A&B = C #1"));
  assert.equal(link.pathname, "qa%26scope@example.com");
  assert.deepEqual([...link.searchParams], [["subject", "Brief"], ["body", "A&B = C #1"]]);
});
