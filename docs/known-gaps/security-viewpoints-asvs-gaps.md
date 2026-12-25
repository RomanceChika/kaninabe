# Twelve candidate viewpoints from the ASVS 5.0.0 level 2 mapping are not in the list yet

Mapping the viewpoints of [security-viewpoints.md](../rules/process/common/standards/security-viewpoints.md) and the review rules to OWASP ASVS 5.0.0 (level 2) left twelve blanks. They are candidates, not viewpoints; whether each becomes a viewpoint is decided by a later unit. The mapping read chapters V1, V2 and V4 to V16 only; V3 and V17 and the level 3 requirements were not read.

| id | Candidate | ASVS requirements |
|---|---|---|
| X1 | Limits on count, amount and resource use | V2.3.2, V2.4.1, V6.3.1, V15.2.2, V4.3, V5.2.1 |
| X2 | Security events: logging of authentication and authorization failures, encoding of logged values | V16.3.1-3, V16.4.1 |
| X3 | Cryptography, random values, hashes, comparison of signatures, key handling | V11, V6.5, V7.2.3 |
| X4 | Session lifetime, revocation, propagation of account disabling | V7.1, V7.3, V7.4 |
| X5 | Secret lifecycle: rotation, least privilege, which job and environment can read | V13.3, V13.2.3 |
| X6 | Dependencies and supply: vulnerable versions, SBOM, update deadlines, contents of the deployed artifact | V15.1, V15.2.1, V13.4.1 |
| X7 | Response headers, caching, Content-Type | V4.1.1, V14.3.2, V14.2.2 |
| X8 | Classification of sensitive data and where it may appear | V14.1, V14.2, V16.2.5 |
| X9 | Verification of signed tokens, assertions and webhooks; OAuth and OIDC client requirements | V9.1-9.2, V6.8, V10.1-10.5 |
| X10 | Deserialization, prototype pollution, parameter pollution | V1.5.2, V15.3.6, V15.3.7 |
| X11 | Destinations of outgoing requests and following redirects (SSRF) | V1.3.6, V15.3.2, V13.2.4 |
| X12 | Upload handling, for the day an upload is added to a spec | V5 |

Several rows rest on a reading of documents that were not read in full, so each is a guess until checked. The change that decides the candidates deletes this file or shrinks the table.
