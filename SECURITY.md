# Security policy

## Supported versions

Only the latest release of Wandelgang receives security fixes. Development happens in a private repository; this public repository is replaced with one snapshot per release, so a fix appears here with the next release.

## Reporting a vulnerability

Please report a vulnerability privately, never in a public issue, pull request or discussion:

- through GitHub's private vulnerability reporting: "Report a vulnerability" on this repository's Security tab, or
- by email to sean@fyychs.org.

Please include:

- the version (shown in the app under Settings → Data and about, and at `/api/health`);
- where the problem is: the server, the web app or its service worker, the container image, or a dependency;
- the steps to reproduce it or a proof of concept, and what an attacker could do with it.

Please do not include real access tokens, API keys or passwords, and no one's personal data; replace them with placeholders. Test only against your own installation, not against other people's data or a running public installation.

## Your own installation

Wandelgang is free software that anyone may run. The operator of an installation, named in its imprint, is responsible for that installation: reports about a particular deployment (its server, configuration, certificates or data) go to its operator. Reports about the code go here.
