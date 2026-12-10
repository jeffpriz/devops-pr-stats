const assert = require("node:assert/strict");
const { test } = require("node:test");

global.self = globalThis;
const { GitRestClient, LineDiffBlockChangeType } = require("azure-devops-extension-api/Git");
const { retrievePRSize } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/prSize.js");
const { getPRDurationSlices } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/statKeepers.js");
const { getSizeTrendChartInfo, sizeTrendChartOptions } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/ChartingInfo.js");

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

test("the combined size trend shows running averages on separate axes", () => {
    const dates = [new Date(2026, 0, 1), new Date(2026, 0, 15), new Date(2026, 0, 29)];
    const data = getSizeTrendChartInfo([
        { startDate: dates[0], runningSizedPRCount: 0 },
        { startDate: dates[1], runningSizedPRCount: 2, runningFiles: 3, runningLines: 24 },
        { startDate: dates[2], runningSizedPRCount: 3, runningFiles: 5, runningLines: 30 }
    ]);
    assert.deepEqual(data.labels, dates.map(date => date.toLocaleDateString()));
    assert.equal(data.datasets.length, 2);
    assert.deepEqual(data.datasets[0].data, [null, 1.5, 1.67]);
    assert.deepEqual(data.datasets[1].data, [null, 12, 10]);
    assert.deepEqual(data.datasets.map(dataset => dataset.yAxisID), ["files", "lines"]);
    assert.notEqual(data.datasets[0].borderColor, data.datasets[1].borderColor);
    assert.deepEqual(sizeTrendChartOptions.scales.yAxes.map(axis => axis.id), ["files", "lines"]);
});

test("the size trend is empty without slices and shows at most the latest 26", () => {
    assert.deepEqual(getSizeTrendChartInfo([]).datasets.map(dataset => dataset.data), [[], []]);
    const slices = Array.from({ length: 28 }, (_, index) => ({
        startDate: new Date(2026, 0, index + 1),
        runningSizedPRCount: 1,
        runningFiles: index,
        runningLines: index * 10
    }));
    const data = getSizeTrendChartInfo(slices);
    assert.equal(data.labels.length, 26);
    assert.equal(data.labels[0], slices[2].startDate.toLocaleDateString());
    assert.equal(data.datasets[0].data[0], 2);
    assert.equal(data.datasets[1].data[25], 270);
});
