// Every web test gets a fresh fake IndexedDB and a clean screen hand-off.
import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach } from "vitest";
import * as store from "../lib/store";

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  store.resetStoreConnection();
  store.memory.shownToken = undefined;
  store.memory.pendingRequest = undefined;
  store.memory.receiveResult = undefined;
});

afterEach(() => {
  cleanup();
});
