/* Shared honest wording. One place, so pages, /api/proof, llms.txt and the README say the same thing. */

export const NOT_A_VERDICT = "A card describes one moment. It is not a score, not a verdict and not advice to buy or use anything.";

export const LIMITS: string[] = [
  "A valid report does not mean the code inside the enclave is good. It says which code was measured, not what that code does.",
  "Hardware enclaves have had vulnerabilities before. A machine that Intel lists as up to date may still have unknown ones.",
  "Every result is about the moment of the check. A service can change its code a minute later.",
  "Any server can pass on a report made by another machine. A fresh nonce shows that the report is new, not who relayed it.",
  "Public source is not proof that this source is what runs. That needs published measurements and a rebuild by someone else.",
  "Only Intel TDX reports are verified. AMD SEV-SNP, AWS Nitro, Intel SGX and GPU reports are recognised or listed, and read not checked.",
  "\"Not found\" means we looked in the place the card names and did not find it there, in a form the checklist knows. The service may publish evidence elsewhere. Where nobody looked, the item reads not checked.",
];

export const NOT_AFFILIATED = "ATTESTORY is not affiliated with any service listed here. They are read as public data sources, by the address shown.";
