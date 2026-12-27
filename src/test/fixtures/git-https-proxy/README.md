# HTTPS proxy fixtures

`src/test/git-https-proxy.test.ts` starts a local HTTPS proxy with these files. It checks that a Backlog Git fetch uses the proxy and certificate authority from the user's own Git settings.

- `ca.pem` is a private certificate authority. The test gives it to Git as a user setting.
- `server.pem` is the proxy's certificate for `localhost`, signed by that authority.
- `server-key.pem` is the private key of the proxy's certificate.

The files are only for this test. No system trusts the authority, so the private key is not a secret. Both certificates are valid until January 1, 2040.
