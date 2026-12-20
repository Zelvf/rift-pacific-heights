# PvP mainnet security review

This first-party review covers the Cloudflare Worker, Durable Object, browser approval flow and Solana transfer accounting. It does not certify custody, regulatory compliance, third-party wallet software or fair competitive play.

## Findings and changes

| Area | Change | Verification |
| --- | --- | --- |
| Opening paid play | An explicit server setting controls both quote generation and acceptance. A deposit alone cannot enable entry. Settlement remains available when entry is disabled. | Offline pause and restart tests |
| Custody and signing | The Worker simulates only unsigned bytes. It verifies the participant signature, chain, reserve, quote contents, expiry and active connection before recording a co-signed entry. Only recorded bytes are submitted. | Offline rejection tests and local validator |
| Payout integrity | Refunds return to the original payer. A server elimination must identify a different participant holding a stake. Each held ticket can be assigned once. | Offline award tests and multiplayer validator run |
| Confirmation and recovery | Finalization checks the serialized transaction, credited amount and fee. Mismatches and uncertain payouts enter review. Timers preserve earlier wakeups. | Offline receipt, retry, recovery and expiry tests |
| Login | The server validates key encoding and group membership, binds the challenge to origin and address, rotates nonces and expires old challenges. Browser approvals check the selected account again. | Login tests and a simulated browser provider |
| Deployment | The public asset build rejects unexpected files and links. Response headers restrict embedding and form submissions. The RPC client refuses redirects. | Build and deployed header checks |

## Open risks

- A single online signing key controls the full balance. Anyone with signing material or Worker deployment authority can move it. Keep reserves limited. Restrict deploy access, protect the account with MFA and move toward a separately controlled signer or audited program with enforceable spending limits. Secure local backups against copying and synchronization.
- The server resolves kills. Client automation, collusion, disconnect abuse and traffic denial remain possible. Fairness, load testing and independent review are outstanding.
- Finality checks rely on the configured RPC. Independently reconcile signatures and balances. A record in review needs operator attention. Do not pay a second time based only on a timeout.
- Actual mainnet staking and settlement with installed wallet extensions were not exercised by this review. Local tests used disposable wallets. No mainnet transfers were initiated by the reviewer.

## Operations

Check the mainnet /health endpoint before play. To suspend new entries set the ENTRIES_OPEN Worker secret to 0. Keep the Worker, signer, RPC and database available for recovery. A change to a Worker secret may restart active sessions. Reconcile all held, checking, queued, sending and review rows before changing the signer. Retain the original transaction signatures and the original database. Do not start another deployment against the same treasury without coordinating its accounting.

Run npm run test:security offline and npm run test:stake against an isolated local validator as described in the README. Run npm audit and scan repository history and staged changes for secrets before each release.
