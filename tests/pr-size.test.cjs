const assert = require("node:assert/strict");
const { test } = require("node:test");

global.self = globalThis;
const { GitRestClient, LineDiffBlockChangeType, VersionControlChangeType, GitVersionType } = require("azure-devops-extension-api/Git");
const { retrievePRSize } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/prSize.js");
const { getPRDurationSlices } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/statKeepers.js");
const { getSizeTrendChartInfo, sizeTrendChartOptions } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/ChartingInfo.js");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const Module = require("node:module");
const originalLoad = Module._load;
let SizeLoadingPanel;
try {
    Module._load = function(request, ...args) {
        if(request === "azure-devops-ui/Spinner") {
            return { Spinner: ({ label }) => React.createElement("span", null, label), SpinnerSize: { medium: "medium" } };
        }
        return originalLoad.call(this, request, ...args);
    };
    ({ SizeLoadingPanel } = require("../node_modules/.cache/pr-size-tests/contributions/PRInfo/SizeLoadingPanel.js"));
} finally {
    Module._load = originalLoad;
}

test("size loading panel dims its contents and displays a loading indicator only while loading", () => {
    const render = loading => renderToStaticMarkup(React.createElement(SizeLoadingPanel, { loading }, "Size data"));
    const loading = render(true);
    assert.match(loading, /aria-busy="true"/);
    assert.match(loading, /prinfo-size-panel-dimmed/);
    assert.match(loading, /role="status"/);
    assert.match(loading, /Loading\.\.\./);
    assert.match(loading, /Size data/);
    const complete = render(false);
    assert.match(complete, /aria-busy="false"/);
    assert.match(complete, /Size data/);
    assert.doesNotMatch(complete, /prinfo-size-panel-dimmed|role="status"|Loading\.\.\./);
});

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

test("never requests more than 10 file diffs at once", async () => {
    const sizes = [];
    const client = {
        getPullRequestIterations: async () => [{ id: 1, commonRefCommit: { commitId: "base" }, sourceRefCommit: { commitId: "source" } }],
        getPullRequestIterationChanges: async () => ({
            changeEntries: Array.from({ length: 25 }, (_, i) => ({ item: { path: "/f" + i } })),
            nextSkip: 0
        }),
        getFileDiffs: async criteria => {
            sizes.push(criteria.fileDiffParams.length);
            return criteria.fileDiffParams.map(() => ({ lineDiffBlocks: [{ changeType: LineDiffBlockChangeType.Add, modifiedLinesCount: 1 }] }));
        }
    };
    assert.deepEqual(await retrievePRSize(client, "repo", "project", 40, 100), { files: 25, lines: 25 });
    assert.deepEqual(sizes, [10, 10, 5]);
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

test("counts added and deleted files alongside edited and renamed files", async () => {
    const client = new GitRestClient();
    const reads = [];
    client.beginRequest = async request => {
        const path = request.routeTemplate;
        if(path.endsWith("/changes")) {
            return { changeEntries: [
                { changeType: VersionControlChangeType.Add | VersionControlChangeType.Edit, item: { path: "/added" } },
                { changeType: VersionControlChangeType.Delete, item: { path: "/deleted" } },
                { changeType: VersionControlChangeType.Rename | VersionControlChangeType.Edit, item: { path: "/new" }, originalPath: "/old" },
                { changeType: VersionControlChangeType.Edit, item: { path: "/edited" } }
            ], nextSkip: 0 };
        }
        if(path.endsWith("/FileDiffs")) {
            assert.deepEqual(request.body.fileDiffParams, [
                { path: "/new", originalPath: "/old" },
                { path: "/edited", originalPath: "/edited" }
            ]);
            return [
                { lineDiffBlocks: [{ changeType: LineDiffBlockChangeType.Edit, originalLinesCount: 1, modifiedLinesCount: 2 }] },
                { lineDiffBlocks: [{ changeType: LineDiffBlockChangeType.Add, modifiedLinesCount: 1 }] }
            ];
        }
        if(path.endsWith("/Items/{*path}")) {
            const query = request.queryParams;
            assert.equal(request.routeValues.project, "project-id");
            assert.equal(query.versionDescriptor.versionType, GitVersionType.Commit);
            assert.equal(query.resolveLfs, true);
            reads.push([query.path, query.versionDescriptor.version, request.httpResponseType || "json"]);
            if(request.httpResponseType === "text/plain") {
                return query.path === "/added" ? "first\r\nsecond" : "one\ntwo\nthree\n";
            }
            return { contentMetadata: { isBinary: false } };
        }
        return [{ id: 1, commonRefCommit: { commitId: "base" }, sourceRefCommit: { commitId: "source" } }];
    };
    assert.deepEqual(await retrievePRSize(client, "repo-id", "project-id", 40, 100), { files: 4, lines: 9 });
    assert.deepEqual(reads, [
        ["/added", "source", "json"], ["/added", "source", "text/plain"],
        ["/deleted", "base", "json"], ["/deleted", "base", "text/plain"]
    ]);
});

test("counts empty files, unterminated lines and binary files correctly", async () => {
    const client = {
        getPullRequestIterations: async () => [{ id: 1, commonRefCommit: { commitId: "base" }, sourceRefCommit: { commitId: "source" } }],
        getPullRequestIterationChanges: async () => ({ changeEntries: [
            { changeType: VersionControlChangeType.Add, item: { path: "/empty" } },
            { changeType: VersionControlChangeType.Add, item: { path: "/line" } },
            { changeType: VersionControlChangeType.Delete, item: { path: "/binary" } }
        ], nextSkip: 0 }),
        getItem: async (repo, path) => ({ contentMetadata: { isBinary: path === "/binary" } }),
        getItemText: async (repo, path) => {
            assert.notEqual(path, "/binary");
            return path === "/empty" ? "" : "unterminated";
        }
    };
    assert.deepEqual(await retrievePRSize(client, "repo", "project", 40, 100), { files: 3, lines: 1 });
});

test("propagates errors retrieving added and deleted file contents", async () => {
    const client = {
        getPullRequestIterations: async () => [{ id: 1, commonRefCommit: { commitId: "base" }, sourceRefCommit: { commitId: "source" } }],
        getPullRequestIterationChanges: async () => ({ changeEntries: [
            { changeType: VersionControlChangeType.Add, item: { path: "/denied" } }
        ], nextSkip: 0 }),
        getItem: async () => { throw new Error("access denied"); }
    };
    await assert.rejects(retrievePRSize(client, "repo", "project", 40, 100), /access denied/);
    client.getItem = async () => ({ contentMetadata: { isBinary: false } });
    client.getItemText = async () => { throw new Error("content unavailable"); };
    await assert.rejects(retrievePRSize(client, "repo", "project", 40, 100), /content unavailable/);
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

test("the combined size trend shows period and running averages on separate axes", () => {
    const dates = [new Date(2026, 0, 1), new Date(2026, 0, 15), new Date(2026, 0, 29)];
    const data = getSizeTrendChartInfo([
        { startDate: dates[0], sizedPRCount: 0, runningSizedPRCount: 0 },
        { startDate: dates[1], sizedPRCount: 2, files: 3, lines: 24, runningSizedPRCount: 2, runningFiles: 3, runningLines: 24 },
        { startDate: dates[2], sizedPRCount: 1, files: 2, lines: 6, runningSizedPRCount: 3, runningFiles: 5, runningLines: 30 }
    ]);
    assert.deepEqual(data.labels, dates.map(date => date.toLocaleDateString()));
    assert.equal(data.datasets.length, 4);
    assert.deepEqual(data.datasets[0].data, [null, 1.5, 1.67]);
    assert.deepEqual(data.datasets[1].data, [null, 12, 10]);
    assert.deepEqual(data.datasets[2].data, [null, 1.5, 2]);
    assert.deepEqual(data.datasets[3].data, [null, 12, 6]);
    assert.deepEqual(data.datasets.map(dataset => dataset.type), ["line", "line", "bar", "bar"]);
    assert.deepEqual(data.datasets.map(dataset => dataset.yAxisID), ["files", "lines", "files", "lines"]);
    assert.notEqual(data.datasets[0].borderColor, data.datasets[1].borderColor);
    assert.deepEqual(sizeTrendChartOptions.scales.yAxes.map(axis => axis.id), ["files", "lines"]);
});

test("the size trend is empty without slices and shows at most the latest 26", () => {
    assert.deepEqual(getSizeTrendChartInfo([]).datasets.map(dataset => dataset.data), [[], [], [], []]);
    const slices = Array.from({ length: 28 }, (_, index) => ({
        startDate: new Date(2026, 0, index + 1),
        sizedPRCount: 1,
        files: index,
        lines: index * 10,
        runningSizedPRCount: 1,
        runningFiles: index,
        runningLines: index * 10
    }));
    const data = getSizeTrendChartInfo(slices);
    assert.equal(data.labels.length, 26);
    assert.equal(data.labels[0], slices[2].startDate.toLocaleDateString());
    assert.equal(data.datasets[0].data[0], 2);
    assert.equal(data.datasets[1].data[25], 270);
    assert.equal(data.datasets[2].data[0], 2);
    assert.equal(data.datasets[3].data[25], 270);
});

test("period size bars distinguish unavailable sizes from zero-sized PRs", () => {
    const data = getSizeTrendChartInfo([
        { startDate: new Date(2026, 0, 1), PRCount: 2, sizedPRCount: 1, files: 0, lines: 0, runningSizedPRCount: 1, runningFiles: 0, runningLines: 0 },
        { startDate: new Date(2026, 0, 15), PRCount: 1, sizedPRCount: 0, files: 0, lines: 0, runningSizedPRCount: 1, runningFiles: 0, runningLines: 0 }
    ]);
    assert.deepEqual(data.datasets[0].data, [0, 0]);
    assert.deepEqual(data.datasets[2].data, [0, null]);
    assert.deepEqual(data.datasets[3].data, [0, null]);
});
