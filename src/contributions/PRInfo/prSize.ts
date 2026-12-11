import { FileDiff, GitRestClient, GitVersionOptions, GitVersionType, VersionControlChangeType } from "azure-devops-extension-api/Git";
import { getPRSizeFromChanges, IPRSize } from "./statKeepers";

export async function retrievePRSize(client:GitRestClient, repositoryId:string, projectId:string, pullRequestId:number, diffBatchSize:number):Promise<IPRSize>
{
    if(!projectId)
    {
        throw new Error("The project ID is unavailable.");
    }

    const iterations = await client.getPullRequestIterations(repositoryId, pullRequestId, projectId);
    if(!iterations || iterations.length === 0)
    {
        throw new Error("No pull request iterations are available.");
    }
    const lastIteration = iterations.reduce((latest, iteration) => iteration.id > latest.id ? iteration : latest);
    if(!lastIteration.commonRefCommit || !lastIteration.commonRefCommit.commitId ||
       !lastIteration.sourceRefCommit || !lastIteration.sourceRefCommit.commitId)
    {
        throw new Error("The pull request iteration is missing its comparison commits.");
    }

    let fileChanges:{path:string, originalPath:string, changeType:VersionControlChangeType}[] = [];
    let skip = 0;
    do
    {
        const changes = await client.getPullRequestIterationChanges(repositoryId, pullRequestId, lastIteration.id, projectId, 1000, skip, 0);
        (changes.changeEntries || []).forEach(c => {
            if(c.item && !c.item.isFolder)
            {
                fileChanges.push({path:c.item.path, originalPath:c.originalPath || c.item.path, changeType:c.changeType});
            }
        });
        if(changes.nextSkip && changes.nextSkip <= skip)
        {
            throw new Error("The pull request changes response did not advance.");
        }
        skip = changes.nextSkip;
    }
    while(skip > 0);

    let diffs:FileDiff[] = [];
    let singleVersionLines = 0;
    const diffChanges:{path:string, originalPath:string}[] = [];
    for(const change of fileChanges)
    {
        const isAdd = (change.changeType & VersionControlChangeType.Add) !== 0;
        const isDelete = (change.changeType & VersionControlChangeType.Delete) !== 0;
        const isRename = (change.changeType & VersionControlChangeType.Rename) !== 0;
        if(isAdd !== isDelete && !isRename)
        {
            const version = {
                version: isAdd ? lastIteration.sourceRefCommit.commitId : lastIteration.commonRefCommit.commitId,
                versionType: GitVersionType.Commit,
                versionOptions: GitVersionOptions.None
            };
            const path = isAdd ? change.path : change.originalPath;
            const item = await client.getItem(repositoryId, path, projectId, undefined, undefined, true, undefined, undefined, version, undefined, true);
            if(!item.contentMetadata)
            {
                throw new Error("File content metadata is unavailable for " + path);
            }
            if(!item.contentMetadata.isBinary)
            {
                const content = await client.getItemText(repositoryId, path, projectId, undefined, undefined, undefined, undefined, undefined, version, undefined, true);
                if(typeof content !== "string")
                {
                    throw new Error("File content is unavailable for " + path);
                }
                const lineBreaks = content.match(/\r\n|\r|\n/g);
                singleVersionLines += (lineBreaks ? lineBreaks.length : 0) + (content.length > 0 && !/[\r\n]$/.test(content) ? 1 : 0);
            }
        }
        else
        {
            diffChanges.push({path:change.path, originalPath:change.originalPath});
        }
    }

    // The file diffs API only accepts between 1 and 10 files per request.
    diffBatchSize = Math.max(1, Math.min(10, Math.floor(diffBatchSize) || 1));
    for(let i = 0; i < diffChanges.length; i += diffBatchSize)
    {
        const batch = await client.getFileDiffs({
            baseVersionCommit: lastIteration.commonRefCommit.commitId,
            targetVersionCommit: lastIteration.sourceRefCommit.commitId,
            fileDiffParams: diffChanges.slice(i, i + diffBatchSize)
        }, projectId, repositoryId);
        diffs = diffs.concat(batch);
    }
    const size = getPRSizeFromChanges(fileChanges.length, diffs);
    size.lines += singleVersionLines;
    return size;
}
