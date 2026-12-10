import { FileDiff, GitRestClient } from "azure-devops-extension-api/Git";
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

    let fileChanges:{path:string, originalPath:string}[] = [];
    let skip = 0;
    do
    {
        const changes = await client.getPullRequestIterationChanges(repositoryId, pullRequestId, lastIteration.id, projectId, 1000, skip, 0);
        (changes.changeEntries || []).forEach(c => {
            if(c.item && !c.item.isFolder)
            {
                fileChanges.push({path:c.item.path, originalPath:c.originalPath || c.item.path});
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
    for(let i = 0; i < fileChanges.length; i += diffBatchSize)
    {
        const batch = await client.getFileDiffs({
            baseVersionCommit: lastIteration.commonRefCommit.commitId,
            targetVersionCommit: lastIteration.sourceRefCommit.commitId,
            fileDiffParams: fileChanges.slice(i, i + diffBatchSize)
        }, projectId, repositoryId);
        diffs = diffs.concat(batch);
    }
    return getPRSizeFromChanges(fileChanges.length, diffs);
}
