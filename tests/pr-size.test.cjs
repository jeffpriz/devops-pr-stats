const assert = require("node:assert/strict");
const { test } = require("node:test");

global.self = globalThis;
const { GitRestClient, LineDiffBlockChangeType } = require("azure-devops-extension-api/Git");
const { retrievePRSize } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/prSize.js");
const { getPRDurationSlices } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/statKeepers.js");

test("retrieves a single-file, single-line PR using project-scoped API requests", async () => {
    const client = new GitRestClient();
    const requests = [];
    client.beginRequest = async request => {
        requests.push(request);
        assert.equal(request.routeValues.project, "project-id");
        if(request.routeTemplate.endsWith("/changes")) {
            return { changeEntries: [{ item: { path: "/file.txt" } }], nextSkip: 0 };
        }
        if(request.routeTemplate.endsWith("/FileDiffs")) {
            assert.deepEqual(request.body, {
                baseVersionCommit: "base",
                targetVersionCommit: "source",
                fileDiffParams: [{ path: "/file.txt", originalPath: "/file.txt" }]
            });
            return [{ lineDiffBlocks: [{ changeType: LineDiffBlockChangeType.Add, modifiedLinesCount: 1 }] }];
        }
        return [{ id: 1, commonRefCommit: { commitId: "base" }, sourceRefCommit: { commitId: "source" } }];
    };

    assert.deepEqual(await retrievePRSize(client, "repo-id", "project-id", 40, 100), { files: 1, lines: 1 });
    assert.equal(requests.length, 3);
    assert.equal(requests[1].queryParams.$compareTo, 0);
});

test("pages changed files, ignores folders and batches renamed files", async () => {
    const calls = [];
    const client = {
        getPullRequestIterations: async () => [
            { id: 2, commonRefCommit: { commitId: "base" }, sourceRefCommit: { commitId: "source" } },
            { id: 1 }
        ],
        getPullRequestIterationChanges: async (repo, pr, iteration, project, top, skip) => {
            calls.push([iteration, project, skip]);
            return skip === 0
                ? { changeEntries: [{ item: { path: "/dir", isFolder: true } }, { item: { path: "/new" }, originalPath: "/old" }], nextSkip: 2 }
                : { changeEntries: [{ item: { path: "/other" } }], nextSkip: 0 };
        },
        getFileDiffs: async (criteria, project) => {
            assert.equal(project, "project-id");
            assert.equal(criteria.fileDiffParams.length, 1);
            return [{ lineDiffBlocks: [{ changeType: LineDiffBlockChangeType.Edit, originalLinesCount: 1, modifiedLinesCount: 2 }] }];
        }
    };
    assert.deepEqual(await retrievePRSize(client, "repo-id", "project-id", 40, 1), { files: 2, lines: 6 });
    assert.deepEqual(calls, [[2, "project-id", 0], [2, "project-id", 2]]);
});

test("reports missing project and API failures instead of treating them as zero", async () => {
    await assert.rejects(retrievePRSize({}, "repo", "", 40, 100), /project ID/);
    await assert.rejects(retrievePRSize({ getPullRequestIterations: async () => [] }, "repo", "project", 40, 100), /No pull request iterations/);
    await assert.rejects(retrievePRSize({ getPullRequestIterations: async () => { throw new Error("access denied"); } }, "repo", "project", 40, 100), /access denied/);
});

test("a single completed PR appears in the size trend", () => {
    const closedDate = new Date();
    const pr = { pullRequestId: 40, closedDate, creationDate: new Date(closedDate.getTime() - 60000) };
    const slices = getPRDurationSlices([pr], new Map([[40, { files: 1, lines: 1 }]]));
    assert.equal(slices.length, 1);
    assert.equal(slices[0].sizedPRCount, 1);
    assert.equal(slices[0].files, 1);
    assert.equal(slices[0].lines, 1);
});
