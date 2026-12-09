import type { Hex } from "viem";

/** StockClub's Base Builder Code, from base.dev > Settings > Builder Codes. */
export const BUILDER_CODE = "bc_hoo4i57a";

/**
 * ERC-8021 attribution suffix for BUILDER_CODE (schema 0): the code's ASCII bytes,
 * its length, the schema id, then the 8021 marker. Built with
 * `Attribution.toDataSuffix({ codes: [BUILDER_CODE] })` from ox/erc8021.
 * Every wallet client in wallet.ts appends it to the transaction calldata.
 */
export const BUILDER_SUFFIX: Hex = "0x62635f686f6f34693537610b0080218021802180218021802180218021";
