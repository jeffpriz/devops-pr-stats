# Privacy Policy

**Pull Request Completion Report** (the "Extension") is an Azure DevOps extension published by OneLuckiDev. This policy explains how the Extension handles information. It applies to both the public and test versions.

_Effective date: December 30, 2026_

## Summary
The Extension runs in your web browser and does not send your data to the publisher or to any third-party service. It has no analytics, telemetry, advertising or tracking.

## Information the Extension accesses
To build its reports, the Extension uses the Azure DevOps APIs to read the following from the repository you are viewing:

- Project and repository identifiers
- Completed pull requests, including their IDs, dates and source and target branches
- Display names of pull request authors and reviewers (people and groups), and their votes
- Changed files and their contents, used only to calculate pull request size (files and lines changed)

Access is limited to the read-only `vso.code` (code) and `vso.code_status` (code status) scopes, and to what your own Azure DevOps permissions allow. The Extension does not create, change or delete anything in your organization.

## How information is used, stored and shared
The information is used only to display statistics to you. It is processed and held in your browser's memory, and is discarded when you leave or reload the page. The Extension does not save it to a database, cookies or browser storage, and the publisher does not receive, sell or share it.

If the Extension cannot determine the size of a pull request, it writes the pull request ID and error details to your browser's developer console. This is not transmitted to the publisher.

## Microsoft services
Azure DevOps and the Visual Studio Marketplace, which host and deliver the Extension, are operated by Microsoft. Their handling of information is covered by the [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement).

## Support requests
If you file an issue on GitHub, the information you include is public and is handled under the [GitHub Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). Do not include confidential or personal information.

## Changes to this policy
Updates will be published in this file, with a new effective date. Its history is available in the GitHub repository.

## Contact
For privacy questions, [file an issue](https://github.com/jeffpriz/devops-pr-stats/issues).
