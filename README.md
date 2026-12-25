# ATTESTORY

Some services say they run inside a secure enclave, a part of a processor that even the machine's owner cannot look into. Such an enclave can produce a signed report about itself. ATTESTORY reads that report from the service's public address, checks it in your browser against one public list of nine items, and shows each item as found, not found, does not match, or not checked. It gives no score and no verdict.

"Runs in a secure enclave" is a claim. ATTESTORY shows the evidence behind it, item by item, and says plainly when there is none.

## Read this before anything else

This repository is the working code behind https://attestory.xyz.

- **What runs today.** Intel TDX reports are verified in the browser up to Intel's root certificate, with Intel's revocation lists and two of its patch lists, the standard one and the newest. The site also checks a fresh random value, the key inside the report, and the code fingerprints. Six public services have a card. Anyone can paste another address.
- **What is read live.** The report comes from the service itself, the lists from Intel, the licence from GitHub's public API, and chain data from Robinhood Chain. The newest reads of services, Intel and GitHub are in an open log (200 kept, 60 shown); reads of the chain are not in it.
- **What the contract does.** AttestoryRegistry keeps declarations, reports and answers side by side. It is deployed on Robinhood Chain at [`0x6241146c46339065c1e1de84538bc5f76ce2c6b6`](https://robinhoodchain.blockscout.com/address/0x6241146c46339065c1e1de84538bc5f76ce2c6b6?tab=contract) and its source is verified on Blockscout. Checks work without it.
- **What is planned and not built.** GPU reports, AMD SEV-SNP and AWS Nitro verification, checks on a schedule, and verification inside the contract. These items read "not checked" today.
- **What nothing here claims.** A valid report does not mean the code inside is good. Hardware enclaves have had vulnerabilities before. ATTESTORY is not affiliated with any listed service, and a card is valid only for the moment of the check.

## Layout

| Path | What it is |
|---|---|
| `src/lib/evidence/` | The verifier: report formats, Intel TDX verification, event log replay, the checklist, declarations, and the run that ties them together. |
| `src/lib/server/` | What the server reads: guarded fetch for pasted addresses, Intel's lists, the open log, the last check of each service. |
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface components. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed address), `services.ts` (the listed services). |
| `contracts/` | Solidity source (`src/`) and Foundry tests (`test/`). |
| `scripts/` | `verify-deployment`, the contract artifact builder, the browser tests, and image tools. |
| `public/` | Static images. |

## Run the tests

Node.js 22 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

### What was checked for this snapshot

2026-12-25 (UTC), Node.js 25.8.2 and forge from Foundry with solc 0.8.30:

- `npm run typecheck` and `npm run lint` exit code 0, `npm test` 100 pass, 0 fail.
- `npm run build` completes with 19 static pages plus the routes that answer per request.
- `forge test` 43 passed: 38 unit and fuzz, 5 invariant. On a local fork of Robinhood Chain, 13 more passed, 11 of them for the token launch.
- `scripts/e2e-browser.mjs` in Chrome, before the token was added: 61 checks passed against the site running locally with real services, 20 passed on a local fork of the chain (declare, report, answer, replace, and floods of entries by strangers).
- npm reports 2 low findings, both in `elliptic` under the verifier library, with no fixed version yet. They are about making signatures; this site only checks them.
- Deployment on that local fork used 2,802,065 gas. The contract has been on the public network since 2026-12-24 (see Contracts).

Not run: a build of the Docker image, a real wallet extension (the browser tests use a stand-in), and a declaration, report or answer on the public network. The workflow in `.github/workflows/tests.yml` has not run yet at the time of writing.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7520. Checks work with no configuration. To write in the contract, connect a wallet in your browser, or on a phone open the site inside a wallet app's browser. Without a store, the check history and the log live in memory and start empty after a restart.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| AttestoryRegistry | [`0x6241146c46339065c1e1de84538bc5f76ce2c6b6`](https://robinhoodchain.blockscout.com/address/0x6241146c46339065c1e1de84538bc5f76ce2c6b6?tab=contract) | block 145341808 |

Anyone can declare where a service's report is and what its code measures as, file the result of a check, and, after declaring for the same domain, answer a report. Every entry is tied to the address that wrote it and nothing is ever deleted. Entries can be looked up by address, so a flood of entries by others hides nobody's. A reporter can point an old report to a newer one. The contract has no owner, no admin, no fee and no upgrade. It has no function to take or return funds: do not send ETH or tokens to it, because they would be stuck there.

## Verify a deployment

```
npm run verify-deployment -- --registry 0x… --tx 0x…
```

The script compares the creation transaction and the code on Robinhood Chain with the build in this repository, and prints PASS or FAIL for each point.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Service reports.** Read by your browser when the service allows it, otherwise by the server. Pasted addresses always go through the server: https only, public addresses only, pinned after one lookup, at most three redirects, 1.5 MB and 15 seconds. When another host answers after a redirect, the check stops there: its report is never credited to the address that was asked.
- **Intel.** Certificates, revocation lists and patch lists are passed on by the server because Intel does not let browsers read them from other sites. They are signed by Intel, and the browser checks those signatures. Kept for one hour.
- **Verifier.** [`@phala/dcap-qvl`](https://www.npmjs.com/package/@phala/dcap-qvl) 0.7.5, the JavaScript version.
- **Patch status.** Intel's standard list commonly follows 12 months after a disclosure, so the newest list is read too. The item follows the standard list, and the card always repeats what the newest list says, each with its number and date.
- **Changes between checks.** RTMR3 also measures which machine answered. Two checks with the same application hash are therefore not listed as a change when only RTMR3 differs. That hash is taken only from a log that replays to the signed registers, in which every RTMR3 row is a runtime event, and only from the part written at boot: dstack writes `compose-hash` before `boot-mr-done`, and whatever comes after `system-ready` is written by the application. A difference in another register is always listed, and so is a service that stops giving its hash. When only RTMR3 differs and a hash is missing, the difference is counted as unclear. Checks from before 25 Dec 2026 have no hash on record.
- **Evidence files.** A loaded file is verified again: what follows from its raw report is worked out again, and the rest, such as the host and the time, is marked as the word of whoever made the file.
- **GitHub.** Whether a repository is public, whether GitHub finds a licence file in it, and which type it recognises. Asked at most once a day per repository, 28 reads an hour in total. One visitor can start at most 4 lookups an hour and one network 8; answers already kept cost nothing. When that is used up, the item stays "not checked" and says why. When GitHub does not answer, its last answer of the past week is shown with its time.
- **Robinhood Chain.** Public RPC endpoints through the site's own relay, which never forwards a signed transaction.
- When any other source does not answer, the item reads "not checked" and numbers read "—".
- When the shared store does not answer, each server process counts requests and keeps its cache by itself until the store is back.
- The server repeats its own checks when somebody opens the site and the last one is older than 15 minutes. There is no schedule.

## Token

$ATTESTORY is the ATTESTORY token on Robinhood Chain. Contract address: `0x985Ec791b938D1D63363f5f00210433C70FB02c5`. It has no promised value, and nothing on the site needs it.

It was launched on 25 December 2026 in one transaction (`0x719ff608d1f08154cb971ef8e97c858bf765eaf49e24b7b09260ca360564167b`):

| Contract | Address | What it does |
|---|---|---|
| `AttestoryToken` | `0x985Ec791b938D1D63363f5f00210433C70FB02c5` | Plain ERC-20, 1,000,000,000 fixed supply, no owner |
| `AttestoryFees` | `0x238e78f8677288E7955931723c2d714cB23240Cc` | Uniswap v4 hook: takes 3% of the ETH side of every buy and sell for `0x5F26A7d59C06E9Fa9a969C42E3A089c5fc21De83`; no settings |
| `AttestoryOpening` | `0x9143a3fdA8E8B7C2b6Bdd6D180402A2bfc74399e` | Did the launch; has no function that changes anything |

The liquidity position (4583335) was minted to `0x000000000000000000000000000000000000dEaD`, so nobody can take it out. The launching wallet `0x6b35c1cAd4748FA711C427DE9dcdcd803BD9a3E0` made the first buy, 3.13% of the supply for 0.1 ETH. `node scripts/launch-kit.mjs --tx <launch transaction> --out <folder>` checks that the transaction carries this repository's code and writes the explorer's verification files.

 Its token features are a concept and none of them exists.

## Deploy your own

1. Build the Docker image from the `Dockerfile`, or import the repository into a Next.js host with the root set to `./`.
2. Set the optional variables you want. The site runs with none of them.

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Server reads of Robinhood Chain | https URL |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Browser reads of Robinhood Chain | https URL without a secret, needed at build time |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared store for history, log and rate limits | https URL and its token |
| `REDIS_URL` | The same store over TCP | `redis://` or `rediss://` URL |
| `STORE_KEY_PREFIX` | Prefix of every key in the store | short text ending in `:` |
| `TRUST_PROXY_HEADERS` | Rate limits per visitor when your own proxy sits in front. Without it, visitors outside Vercel share one limit | `1` |
| `CLIENT_IP_HEADER` | The header in which your proxy puts the visitor's address. Works only with the variable above, and only if nobody can reach the server around the proxy | header name, for example `cf-connecting-ip` |
| `TRUSTED_PROXY_HOPS` | Without `CLIENT_IP_HEADER`: which `x-forwarded-for` entry counts, from the right | whole number, default 1 |

3. Check that `/` answers 200, `/api/health` answers JSON (`store` reads `ok`, `failing` or `none`), and `/check` finishes a check.
4. For the contract, send the creation code and arguments in `src/lib/contracts/registry-code.json` from the wallet that should publish checklist 1. The constructor takes the item count and the hash of checklist 1. Put the address, block and transaction into `src/config/contracts.ts`, then run `npm run verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. To list another service, add it to `src/config/services.ts`: a public https address that needs no account. Leave the repository empty when the answer itself names one. Otherwise give one only after looking for it, and write in `sourceNote` where the link was seen, or that you found it yourself. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the verifier, the guarded fetch, the API routes and transaction building are in scope; the listed services, wallets, RPC providers and explorers are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The Roboto font is self-hosted under the SIL Open Font License (`src/fonts/LICENSE-roboto.txt`). Wallet logos belong to their projects and only identify the wallet. The names of listed services belong to their owners and are used only to say which address was read. npm dependencies keep their own licenses. The ATTESTORY name, logo and artwork belong to the project and are not licensed for reuse as a brand.
