/*
 * The services with a card. Every card is built by reading the address below; nothing here states a result. `about` only repeats
 * what the address returns, `sourceNote` says where the repository link comes from. Not affiliated with any of them.
 *
 * To add one: a public https address that needs no account. Leave `repo` null when the answer itself names a repository. Otherwise give
 * one only after looking for it, and say in `sourceNote` where the link was seen, or that we found it ourselves.
 */

export type Service = {
  id: string;
  /** Shown name: always the host that is read. */
  host: string;
  about: string;
  /** Address of the report. {nonce} is replaced with 32 random bytes in hex, {uuid} with a random UUID, {pick} with `pick`'s result. */
  url: string;
  /** Reads a public list first and takes the first entry whose text matches, for services that report per model. */
  pick?: { url: string; list: string; id: string; where: string };
  repo: string | null;
  sourceNote: string;
};

const FROM_ANSWER = "Taken from the answer that holds the report, each time it is read. It is the service's own statement about what made the report.";

export const SERVICES: readonly Service[] = [
  {
    id: "cloud-api-near-ai",
    host: "cloud-api.near.ai",
    about: "An inference API. The address returns an enclave report.",
    url: "https://cloud-api.near.ai/v1/attestation/report?nonce={nonce}",
    repo: "nearai/cloud-api",
    sourceNote: "Linked from the operator's home page, near.ai, when we looked on 24 Dec 2026. The answer itself names no repository.",
  },
  {
    id: "inference-phala-com",
    host: "inference.phala.com",
    about: "An inference API. The address returns an enclave report.",
    url: "https://inference.phala.com/v1/attestation/report?nonce={nonce}",
    repo: null,
    sourceNote: FROM_ANSWER,
  },
  {
    id: "api-redpill-ai",
    host: "api.redpill.ai",
    about: "An inference API. The address returns an enclave report.",
    url: "https://api.redpill.ai/v1/attestation/report?nonce={nonce}",
    repo: null,
    sourceNote: FROM_ANSWER,
  },
  {
    id: "api-venice-ai",
    host: "api.venice.ai",
    about: "An inference API. The address returns an enclave report per model. This card reads the first model that the service's own list marks as having one.",
    url: "https://api.venice.ai/api/v1/tee/attestation?model={pick}&nonce={nonce}",
    pick: { url: "https://api.venice.ai/api/v1/models", list: "data", id: "id", where: "\"supportsTeeAttestation\":true" },
    repo: null,
    sourceNote: FROM_ANSWER,
  },
  {
    id: "inference-tinfoil-sh",
    host: "inference.tinfoil.sh",
    about: "An inference API. The address returns an enclave report.",
    url: "https://inference.tinfoil.sh/.well-known/tinfoil-attestation",
    repo: "tinfoilsh/confidential-model-router",
    sourceNote: "Linked from the operator's documentation, docs.tinfoil.sh, when we looked on 24 Dec 2026. The answer itself names no repository.",
  },
  {
    id: "enclave-trymaple-ai",
    host: "enclave.trymaple.ai",
    about: "A backend address of a chat application. It returns an enclave document for a random value.",
    url: "https://enclave.trymaple.ai/attestation/{uuid}",
    repo: "MaplePrivacyLabs/Maple",
    sourceNote: "Found by us under the application's name on GitHub; we saw no link to it from this address. Its README says the backend is in the folder services/opensecret, which has its own licence file (AGPL-3.0).",
  },
];

export const serviceById = (id: string) => SERVICES.find((s) => s.id === id) ?? null;

/** The one-click check on the home page and /check. */
export const FIRST_SERVICE = SERVICES[0];

/** What a check needs to know about a listed service. */
export const targetOf = (s: Service) => ({ host: s.host, url: s.url, repo: s.repo, repoFrom: s.repo ? s.sourceNote : undefined, pick: s.pick });
