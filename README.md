# Azure DevOps Pull Request Stats

[![Build Status](https://oneluckidev.visualstudio.com/OneLuckiDev/_apis/build/status/jeffpriz.devops-pr-stats?branchName=main)](https://oneluckidev.visualstudio.com/OneLuckiDev/_build/latest?definitionId=34&branchName=main)

This Extension to Azure DevOps will give you a new Hub in your repositories section that is aimed at providing some statistical insights in to your Pull Request process.  This will show you things like the average time a PR is open.  It will show you what branches are getting pull requests created for.  It will show you who is approving the Pull Requests, and what their voting trends are.  It will also show you what Groups have been assigned as reviewers of the Pull Requests are, and show you their voting history on the Pull Requests for your repository.

Choose a completed timeframe to retrieve all matching pull requests, or limit the report to the most recent 500, 1000, 1500, 2000, or 2500 pull requests. Filter the retrieved completed PRs by source and/or target branch using the textboxes. Enter a full branch name or use `*` as a wildcard (for example, `feature/*`); leave a textbox blank to include all branches for that filter. When both filters are set, a PR must match both.

Pull request size statistics are loaded separately. Added and deleted text files count all their lines; binary files count as files but not lines. If a size cannot be retrieved, it is excluded from the averages; check the browser console for details.

## Development
Use Node.js 24 and run `npm ci` followed by `npm run compile`. Run `npm run test:size` for the PR size checks. React remains on 16.14 because the Azure DevOps UI and chart components declare React 16 peer dependencies.



## Images
![json text](images/repoHub.PNG)


## Source
[GitHub](https://github.com/jeffpriz/devops-pr-stats)

## Issues
[File an issue](https://github.com/jeffpriz/devops-pr-stats/issues)

## Credits
[Jeff Przylucki](http://www.oneluckidev.com)