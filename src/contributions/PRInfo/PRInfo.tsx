import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import * as API from "azure-devops-extension-api";
import { GitServiceIds, IVersionControlRepositoryService } from "azure-devops-extension-api/Git";
import { Header, TitleSize } from "azure-devops-ui/Header";
import { Page } from "azure-devops-ui/Page";
import { GitRestClient, FileDiff, GitPullRequest, PullRequestStatus, GitPullRequestSearchCriteria, GitBranchStats } from "azure-devops-extension-api/Git";
import { CommonServiceIds, getClient } from "azure-devops-extension-api";
import { showRootComponent } from "../../Common";
import { GitRepository, IdentityRefWithVote } from "azure-devops-extension-api/Git";
import {  fixedColumns,  ITableItem } from "./TableData";
import { getPieChartInfo, getStackedBarChartInfo, stackedChartOptions,BarChartSize, getDurationBarChartInfo,getPullRequestsCompletedChartInfo, getSizeTrendChartInfo } from "./ChartingInfo";
import { ArrayItemProvider } from "azure-devops-ui/Utilities/Provider";
import { Card } from "azure-devops-ui/Card";
import { Table } from "azure-devops-ui/Table";
import { ObservableArray, ObservableValue } from "azure-devops-ui/Core/Observable";
import { Toast } from "azure-devops-ui/Toast";
import { ZeroData, ZeroDataActionType } from "azure-devops-ui/ZeroData";
import { Spinner, SpinnerSize } from "azure-devops-ui/Spinner";
import * as statKeepers from "./statKeepers";
import { Doughnut, Bar } from 'react-chartjs-2';
import { Dropdown } from "azure-devops-ui/Dropdown";
import { IListBoxItem } from "azure-devops-ui/ListBox";
import { Observer } from "azure-devops-ui/Observer";
import { DropdownSelection } from "azure-devops-ui/Utilities/DropdownSelection";
import { tooltipString } from "azure-devops-ui/Utilities/Date";
import { matchesBranch } from "./branchFilter";
import { applyThemeToCharts } from "./ChartingInfo";


interface IRepositoryServiceHubContentState {
    repository: GitRepository | null;
    exception: string;
    isToastVisible: boolean;
    isToastFadingOut: boolean;
    foundCompletedPRs: boolean;
    doneLoading:boolean;
    sourceBranchFilter:string;
    targetBranchFilter:string;
}



class RepositoryServiceHubContent extends React.Component<{}, IRepositoryServiceHubContentState> {

    private tableArrayData:ArrayItemProvider<ITableItem>;

    private itemProvider:ObservableArray<ITableItem | ObservableValue<ITableItem | undefined>>;
    private toastRef: React.RefObject<Toast> = React.createRef<Toast>();
    private totalDuration:number = 0;
    private durationDisplayObject:statKeepers.IPRDuration;
    private targetBranches:statKeepers.INameCount[] = [];
    private branchDictionary:Map<string, statKeepers.INameCount>;

    private approverList: ObservableValue<statKeepers.IReviewWithVote[]>;
    private approverDictionary:Map<string, statKeepers.IReviewWithVote>;


    private approvalGroupList: statKeepers.IReviewWithVote[] =[];
    private approvalGroupDictionary: Map<string, statKeepers.IReviewWithVote>;
    public readonly noReviewerText:string ="No Reviewer";

    public myBarChartDims:BarChartSize;
    public PRCount:number = 0;
    //private completedDate:Date;
    private readonly dayMilliseconds:number = ( 24 * 60 * 60 * 1000);
    private readonly pullRequestsPageSize:number = 500;
    private completedDate:ObservableValue<Date>;
    private displayText:ObservableValue<string>;
    private rawPRCount:number= 0;
    private selectedPRLimit:number | undefined = undefined;
    private pullRequests:GitPullRequest[] = [];
    private dateSelection:DropdownSelection;
    private mondayBeforeEarliestPR:Date = new Date();
    private durationSlices:statKeepers.IDurationSlice[] = [];
    private readonly sizeRequestConcurrency:number = 5;
    private readonly diffBatchSize:number = 100;
    private prSizeRequests:Map<number, Promise<statKeepers.IPRSize | undefined>> = new Map<number, Promise<statKeepers.IPRSize | undefined>>();
    private prSizes:Map<number, statKeepers.IPRSize> = new Map<number, statKeepers.IPRSize>();
    private sizeLoadToken:number = 0;
    private sizeLoading:boolean = false;
    private sizedPRCount:number = 0;
    private averageFiles:number = 0;
    private averageLines:number = 0;
    private dateSelectionChoices = [
        { text: "Last 7 Days", id: "7" },
        { text: "Last 14 Days", id: "14" },
        { text: "Last 30 Days", id: "30" },
        { text: "Last 60 Days", id: "60" },
        { text: "Last 90 Days", id: "90" },
        { text: "Last 1 Year", id: "365" },
        { text: "Top 500 PRs", id: "top-500" },
        { text: "Top 1000 PRs", id: "top-1000" },
        { text: "Top 1500 PRs", id: "top-1500" },
        { text: "Top 2000 PRs", id: "top-2000" },
        { text: "Top 2500 PRs", id: "top-2500" }

    ];

    constructor(props: {}) {
        super(props);
        this.tableArrayData=this.getTableItemProvider([]);
        this.itemProvider = new ObservableArray<ITableItem | ObservableValue<ITableItem | undefined>>(this.getTableItemProvider([]).value);
        this.state = { repository: null,   exception: "", isToastFadingOut:false, isToastVisible:false, foundCompletedPRs:true, doneLoading:false, sourceBranchFilter:"", targetBranchFilter:""};
        this.durationDisplayObject = {days:0, hours:0, minutes:0, seconds:0, milliseconds:0};
        
        this.myBarChartDims = {height:250, width:500};


        
        this.dateSelection = new DropdownSelection();
        this.dateSelection.select(2);
        this.completedDate = new ObservableValue<Date>(this.getDateForSelectionIndex(2));
        this.displayText =  new ObservableValue<string>("Completed Since " + this.completedDate.value.toLocaleDateString());

        this.branchDictionary = new Map<string,statKeepers.INameCount>();
        this.approvalGroupDictionary = new Map<string,statKeepers.IReviewWithVote>();
        this.approverDictionary = new Map<string, statKeepers.IReviewWithVote>();
        this.approverList = new ObservableValue<statKeepers.IReviewWithVote[]>([]);
        this.initCollectionValues()
        
    }
    private initCollectionValues()
    {
        this.totalDuration = 0;
        this.PRCount = 0;
        this.approvalGroupDictionary.clear();
        this.approverDictionary.clear();
        this.branchDictionary.clear();
        this.approverDictionary.set(this.noReviewerText, {name:this.noReviewerText,value:0, notVote:0, voteApprove:0, voteReject:0, voteWait:0});
        this.approverList.value = [];
        this.targetBranches= [];
        this.approvalGroupList= [];        
    }


    private getDateForSelectionIndex(ndx:number):Date
    {
        let dateOffset:number =0;
        if(this.dateSelectionChoices.length >= ndx)
        {
            dateOffset = this.getPRLimit(this.dateSelectionChoices[ndx].id) || Number.parseInt(this.dateSelectionChoices[ndx].id);
        }
        let RetDate:Date = new Date(new Date().getTime() - (dateOffset * this.dayMilliseconds));

        return RetDate;
    }

    public async componentDidMount() {
        await SDK.init();
        applyThemeToCharts();
        try{
            const repoSvc = await SDK.getService<IVersionControlRepositoryService>(GitServiceIds.VersionControlRepositoryService);
            const wiSvc = await SDK.getService(CommonServiceIds.LocationService)
            var repository = await repoSvc.getCurrentGitRepository();
            var exception = "";       
            //var count:number = -1;
            let prTableList:ITableItem[] = []
            let prTableArrayObj:ArrayItemProvider<ITableItem> = this.getTableItemProvider([]);
            
            if(repository)
            {            
                this.setState({repository:repository});
                //let prList:GitPullRequest[] = await this.retrievePullRequestRowsFromADO(repository.id);
                await this.LoadData();                
                
                if(this.rawPRCount < 1)
                {
                    this.setState({foundCompletedPRs:false, isToastFadingOut:false, isToastVisible:false, exception:"", doneLoading:true});
                }
                else
                {
                    this.setState({foundCompletedPRs:true, isToastFadingOut:false, isToastVisible:false, exception:"", doneLoading:true});
                }
                
                
            }           
            
        }
        catch(ex)
        {
            exception = " Error Retrieving Pull Requests -- " + String(ex);
            this.toastError(exception);
            
        }

    }

    public async GetGitAPIClient(repositoryID:string)
    {
        if(repositoryID)
        {            
            let searchCriteria = {status:PullRequestStatus.Completed, includeLinks:true, creatorId:"", reviewerId: "", repositoryId: repositoryID, sourceRefName: "",targetRefName:"", sourceRepositoryId: repositoryID} as GitPullRequestSearchCriteria;
            let prList: GitPullRequest[] = await API.getClient(GitRestClient).getPullRequests(repositoryID, searchCriteria);

        }
    }

    private onSelect = (event: React.SyntheticEvent<HTMLElement>, item: IListBoxItem<{}>) => {
        this.selectedPRLimit = this.getPRLimit(item.id);
        if(this.selectedPRLimit)
        {
            this.completedDate.value = new Date(0);
            this.displayText.value = "Top " + this.selectedPRLimit;
        }
        else
        {
            this.completedDate.value = new Date((new Date().getTime() - (Number.parseInt(item.id) * this.dayMilliseconds)))
            this.displayText.value =  "Completed Since " + this.completedDate.value.toLocaleDateString();
        }
        this.approverList.value = [];
        this.handleDateChange();
    };

    private onSourceBranchFilterChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({sourceBranchFilter:event.currentTarget.value}, () => this.updatePullRequestData());
    };

    private onTargetBranchFilterChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({targetBranchFilter:event.currentTarget.value}, () => this.updatePullRequestData());
    };

    private GetTableDataFunctions(prList:GitPullRequest[]):ArrayItemProvider<ITableItem>
    {
        if(prList)
        {
            let prTableList = this.getPullRequestRows(prList);
            let prTableArrayObj = this.getTableItemProvider(prTableList);
            return prTableArrayObj;
        }
        else {
            this.setState({isToastVisible:true, exception:"The List of Pull Requests was not provided when attempting to build the table objects"});
            return new ArrayItemProvider([]);
        }
    }


    private async LoadData()
    {
        if(this.state.repository)
        {
            this.pullRequests = (await this.retrievePullRequestRowsFromADO(this.state.repository.id)).sort(statKeepers.ComparePRClosedDate);
            this.rawPRCount = this.pullRequests.length;
            this.updatePullRequestData();
        }
        else
        {
            this.setState({isToastVisible:true, exception:"The Repository ID was not found when attempting to load data!"});
        }
    }

    private updatePullRequestData()
    {
        let prList = this.pullRequests.filter(pr =>
            matchesBranch(pr.sourceRefName, this.state.sourceBranchFilter) &&
            matchesBranch(pr.targetRefName, this.state.targetBranchFilter));
        this.itemProvider = new ObservableArray<ITableItem | ObservableValue<ITableItem | undefined>>([]);
        this.GetTableDataFunctions(prList);
        this.mondayBeforeEarliestPR = statKeepers.getMondayBeforeEarliestPR(prList);
        this.durationSlices = statKeepers.getPRDurationSlices(prList, this.prSizes);
        this.AssembleData();
        this.updateSizeAverages(prList);
        this.loadPRSizes(prList);
    }

    private updateSizeAverages(prList:GitPullRequest[])
    {
        let files = 0;
        let lines = 0;
        let count = 0;
        prList.forEach(pr => {
            let size = pr.closedDate >= this.completedDate.value ? this.prSizes.get(pr.pullRequestId) : undefined;
            if(size)
            {
                files += size.files;
                lines += size.lines;
                count++;
            }
        });
        this.sizedPRCount = count;
        this.averageFiles = count > 0 ? files / count : 0;
        this.averageLines = count > 0 ? lines / count : 0;
    }

    //Azure DevOps has no single API for PR size, so for each PR we read the changed files of its last iteration and diff them
    private async retrievePRSize(pr:GitPullRequest):Promise<statKeepers.IPRSize | undefined>
    {
        try
        {
            const repositoryId = this.state.repository!.id;
            const client = getClient(GitRestClient);
            const iterations = await client.getPullRequestIterations(repositoryId, pr.pullRequestId);
            if(!iterations || iterations.length === 0)
            {
                return undefined;
            }
            const lastIteration = iterations[iterations.length - 1];
            let fileChanges:{path:string, originalPath:string}[] = [];
            let skip = 0;
            do
            {
                const changes = await client.getPullRequestIterationChanges(repositoryId, pr.pullRequestId, lastIteration.id, undefined, 1000, skip, 0);
                (changes.changeEntries || []).forEach(c => {
                    if(c.item && !c.item.isFolder)
                    {
                        fileChanges.push({path:c.item.path, originalPath:c.originalPath || c.item.path});
                    }
                });
                skip = changes.nextSkip;
            }
            while(skip > 0);

            let diffs:FileDiff[] = [];
            for(let i = 0; i < fileChanges.length; i += this.diffBatchSize)
            {
                const batch = await client.getFileDiffs({
                    baseVersionCommit: lastIteration.commonRefCommit.commitId,
                    targetVersionCommit: lastIteration.sourceRefCommit.commitId,
                    fileDiffParams: fileChanges.slice(i, i + this.diffBatchSize)
                }, "", repositoryId);
                diffs = diffs.concat(batch);
            }
            return statKeepers.getPRSizeFromChanges(fileChanges.length, diffs);
        }
        catch(ex)
        {
            console.warn("Unable to determine size of pull request " + pr.pullRequestId + ": " + ex);
            return undefined;
        }
    }

    private async loadPRSizes(prList:GitPullRequest[])
    {
        if(!this.state.repository)
        {
            return;
        }
        const token = ++this.sizeLoadToken;
        const pending = prList.filter(pr => pr.closedDate >= this.completedDate.value && !this.prSizeRequests.has(pr.pullRequestId));
        const hasUnsized = prList.some(pr => pr.closedDate >= this.completedDate.value && !this.prSizes.has(pr.pullRequestId));
        if(!hasUnsized)
        {
            this.sizeLoading = false;
            return;
        }
        this.sizeLoading = true;
        this.forceUpdate();

        let next = 0;
        const worker = async () => {
            while(next < pending.length)
            {
                const pr = pending[next++];
                const request = this.retrievePRSize(pr);
                this.prSizeRequests.set(pr.pullRequestId, request);
                const size = await request;
                if(size)
                {
                    this.prSizes.set(pr.pullRequestId, size);
                }
            }
        };
        const workers:Promise<void>[] = [];
        for(let i = 0; i < this.sizeRequestConcurrency; i++)
        {
            workers.push(worker());
        }
        await Promise.all(workers);
        //requests started by an earlier (superseded) load may still be running, wait for them too
        await Promise.all(prList.map(pr => this.prSizeRequests.get(pr.pullRequestId)));

        if(token === this.sizeLoadToken)
        {
            this.sizeLoading = false;
            this.durationSlices = statKeepers.getPRDurationSlices(prList, this.prSizes);
            this.updateSizeAverages(prList);
            this.forceUpdate();
        }
    }

    private async handleDateChange()
    {
        this.setState({doneLoading:false});
        if(this.state.repository)
        {
            await this.LoadData();
        }
        this.setState({doneLoading:true});
    }

    private AssembleData()
    {
        try
        {
            let tempapproverList:statKeepers.IReviewWithVote[] = [];
            let averageOpenTime =0;
            if(this.PRCount > 0)
            {
                 averageOpenTime = this.totalDuration / this.PRCount;
            }
        
            
            this.branchDictionary.forEach((thisBranchItem) =>{
                this.targetBranches.push(thisBranchItem);
            });
            this.approverDictionary.forEach((value)=>{
                //we will only put the "No Reviewer" item in if we had a PR with no reviewer
                if(value.name == this.noReviewerText)
                {
                    if(value.value > 0)
                    {
                        tempapproverList.push(value);
                    }

                }
                else {
                    tempapproverList.push(value);
                }
                
            })

            this.approvalGroupDictionary.forEach((value)=>{
                this.approvalGroupList.push(value);
            });

            //sort the lists
            this.approvalGroupList = this.approvalGroupList.sort(statKeepers.CompareReviewWithVoteByValue);
            this.approverList.value = tempapproverList.sort(statKeepers.CompareReviewWithVoteByValue);
            this.targetBranches = this.targetBranches.sort(statKeepers.CompareINameCountByValue);

            this.durationDisplayObject = statKeepers.getMillisecondsToTime(averageOpenTime);
        }
        catch(ex)
        {
            this.toastError("Assembling data: " + ex);
        }
        this.setState({doneLoading:true});
    }

    public AddRowItem(item:ITableItem)
    {
        const asyncRow = new ObservableValue<ITableItem | undefined>(undefined);
        this.itemProvider.push(asyncRow);

        asyncRow.value =
        {
            createdBy: item.createdBy,
            prCreatedDate: item.prCreatedDate,
            prCompleteDate: item.prCompleteDate,
            sourceBranch: item.sourceBranch,
            targetBranch:item.targetBranch,
            id: item.id,
            prOpenTime: item.prOpenTime,
            status:item.status,
            reviewerCount: item.reviewerCount
        };
        
    }


    ///
    public async retrievePullRequestRowsFromADO(repositoryId:string): Promise<GitPullRequest[]>
    {
        let searchCriteria = {status:PullRequestStatus.Completed, includeLinks:false, creatorId: "", reviewerId: "", repositoryId: "", sourceRefName: "",targetRefName:"", sourceRepositoryId: ""} as GitPullRequestSearchCriteria;
        const client = getClient(GitRestClient);
        let prList:GitPullRequest[] = [];
        let skip = 0;

        while(!this.selectedPRLimit || prList.length < this.selectedPRLimit)
        {
            const remaining = this.selectedPRLimit ? this.selectedPRLimit - prList.length : this.pullRequestsPageSize;
            const pageSize = Math.min(this.pullRequestsPageSize, remaining);
            const page = await client.getPullRequests(repositoryId, searchCriteria, undefined, undefined, skip, pageSize);
            prList = prList.concat(page);
            skip += page.length;

            if(page.length === 0)
            {
                break;
            }

            if(!this.selectedPRLimit && page.some(pr => pr.closedDate < this.completedDate.value))
            {
                break;
            }
        }

        return prList;
    }

    private getPRLimit(selectionId:string):number | undefined
    {
        if(selectionId.indexOf("top-") !== 0)
        {
            return undefined;
        }

        return Number.parseInt(selectionId.substring(4));
    }



    ///
    public getPullRequestRows(prList:GitPullRequest[]): ITableItem[]
    {
       
        let rows:ITableItem[] = [];
        try{
            if(prList)
            {        
                this.initCollectionValues();
                prList.forEach((value)=>{
                    if(value.closedDate >= this.completedDate.value)
                    {
                        let reviewerName = "-- no reviewers --"
                        if(value.reviewers.length > 0)
                        {
                            reviewerName = value.reviewers[0].displayName;
                        }                    
                        let PROpenDuration = value.closedDate.valueOf() - value.creationDate.valueOf();
                        
                        let thisPR:ITableItem = {createdBy:value.createdBy.displayName, prCreatedDate:value.creationDate, prCompleteDate:value.closedDate, sourceBranch:value.sourceRefName, targetBranch: value.targetRefName, id: value.pullRequestId.toString(), prOpenTime: PROpenDuration, status:value.status.toString(), reviewerCount:value.reviewers.length};
                        
                        this.AddPRDurationToTotalDuration(value);
                        this.AddPRTargetBranchToStat(value);

                        this.AddPRReviewerToStat(value);

                        rows.push(thisPR);
                        this.AddRowItem(thisPR);

                        //this.AddRowItem(thisPR);
                        if(!this.state.foundCompletedPRs)
                        {
                            this.setState({foundCompletedPRs:true, repository:this.state.repository, isToastFadingOut:false, isToastVisible:false, exception:"", doneLoading:true});
                            
                        }
                        if(!this.state.doneLoading){
                            this.setState({doneLoading:true});
                        }
                        this.PRCount +=1;
                    }
                });
            }
            else{
                this.setState({doneLoading:true});
            }
        }
        catch(ex)
        {
            let exception = " Error Retrieving Pull Requests -- " + String(ex);
            this.toastError("Getting Rows: " + exception);
        }

        return rows;
    }

    private AddPRDurationToTotalDuration(thisPR:GitPullRequest)
    {
        //get the milliseconds that this PR Was open
        let thisPRDuration = thisPR.closedDate.valueOf() - thisPR.creationDate.valueOf();
        this.totalDuration += thisPRDuration;
    }

    private AddPRTargetBranchToStat(thisPR:GitPullRequest)
    {
        let branchnameOnly = thisPR.targetRefName.replace("refs/heads/","")
        let branch = branchnameOnly;
        if (branchnameOnly.split('/').length > 1)
        {
            branch = branchnameOnly.split('/')[0] + "/*";
        }


        if(this.branchDictionary.has(branch))
        {
            let thisref = this.branchDictionary.get(branch);
            if(thisref)
            {
                thisref.value = thisref.value +1;                
            }
            
        }
        else
        {
            this.branchDictionary.set(branch, {name: branch, value:1});
        }
    }

    private AddPRReviewerToStat(thisPR:GitPullRequest)
    {

        if(thisPR.reviewers.length > 0)
        {
            thisPR.reviewers.forEach(value =>{
                if(!value.isContainer)
                {
                    this.AddPRIdentityToStat(value);
                }
                else
                {
                    this.AddPRApprovalGroupToStat(value);
                }
            });
            
        }
        else
        {
            let thisref = this.approverDictionary.get(this.noReviewerText);
            if(thisref)
            {
                thisref.value = thisref.value +1;                
            }
        }
    }

    private AddPRIdentityToStat(thisValue:IdentityRefWithVote)
    {
        let thisID = thisValue.displayName;
        let thisName = thisValue.displayName;
        if(this.approverDictionary.has(thisID))
        {
            let thisApprover = this.approverDictionary.get(thisID);
            if(thisApprover)
            {
                thisApprover.value = thisApprover.value + 1;
                this.AddVoteCount(thisApprover,thisValue.vote);
                this.approverDictionary.set(thisID, thisApprover);            
            }            
        }
        else {
            
            let newVoteStat:statKeepers.IReviewWithVote = {name:thisName, value:1, voteApprove:0, voteReject:0, voteWait:0,notVote:0};
            this.AddVoteCount(newVoteStat, thisValue.vote);
            this.approverDictionary.set(thisID, newVoteStat);
        }
    }

    private AddPRApprovalGroupToStat(thisValue:IdentityRefWithVote)
    {

        let thisID = thisValue.displayName;
        let thisName = thisValue.displayName;
        let nameParts = thisName.split("\\")
        if(nameParts.length == 2)
        {
            thisName = nameParts[1];
        }
        if(this.approvalGroupDictionary.has(thisID))
        {
            thisValue.vote

            let thisApprover = this.approvalGroupDictionary.get(thisID);
            if(thisApprover)
            {
                thisApprover.value = thisApprover.value + 1;
                this.AddVoteCount(thisApprover,thisValue.vote);
                this.approvalGroupDictionary.set(thisID, thisApprover);          
            
            }            
        }
        else {
            let newVoteStat:statKeepers.IReviewWithVote = {name:thisName, value:1, voteApprove:0, voteReject:0, voteWait:0,notVote:0};
            this.AddVoteCount(newVoteStat, thisValue.vote);
            this.approvalGroupDictionary.set(thisID, newVoteStat);
            
        }
    }

    private AddVoteCount(statItem:statKeepers.IReviewWithVote, vote:number )
    {
        if(vote == 10 || vote ==5)
        {
            statItem.voteApprove++;
        }
        else if (vote == 0)
        {
            statItem.notVote++;
        }
        else if (vote == -5)
        {
            statItem.voteWait++;
        }
        else if(vote == -10)
        {
            statItem.voteReject++;
        }

    }



    public getTableItemProvider(prRows:ITableItem[]):ArrayItemProvider<ITableItem>
    {
            return new ArrayItemProvider<ITableItem>(
                prRows.map((item: ITableItem) => {
                const newItem = Object.assign({}, item);                
                return newItem;
            })
        );
    }

    private toastError(toastText:string)
    {
        this.setState({isToastVisible:true, isToastFadingOut:false, exception:toastText,repository:this.state.repository})
    }






    public render(): JSX.Element {
        let isToastVisible = this.state.isToastVisible;
        let foundCompletedPRs = this.state.foundCompletedPRs;
        let doneLoading = this.state.doneLoading;
        let targetBranchChartData = getPieChartInfo(this.targetBranches);
        let reviewerPieChartData = getPieChartInfo(this.approverList.value);
        let groupBarChartData = getStackedBarChartInfo(this.approvalGroupList,"");
        let reviewerBarChartData = getStackedBarChartInfo(this.approverList.value, this.noReviewerText);
        let smallNumberOfReviewers = reviewerPieChartData.labels.length < 7
        let durationTrenChartData = getDurationBarChartInfo(this.durationSlices);
        let closedPRChartData = getPullRequestsCompletedChartInfo(this.durationSlices);
        let filesTrendChartData = getSizeTrendChartInfo(this.durationSlices, "files");
        let linesTrendChartData = getSizeTrendChartInfo(this.durationSlices, "lines");
        if(doneLoading)
        {


            if(!foundCompletedPRs)
            {
                return(
                    <Page className="sample-hub flex-grow">                
                    <Header title="Repository PR Stats" titleSize={TitleSize.Large} />
    
                    <ZeroData
                    primaryText="No Completed Pull Requests found in this Repository"
                    secondaryText={
                        <span>
                           This report is designed to give you stats and information about the Pull Request completions in your repository, it will begin providing data as you begin completing Pull Requests in this repository
                        </span>
                    }
                    imageAltText="Bars"
                    imagePath={"./emptyPRList.png"}
                    
                    />
                    </Page>
                );
            }
            else
            {   
                return(

                    <Page className="flex-grow prinfo-hub">                
                    <Header title="Repository PR Stats" titleSize={TitleSize.Large} />

                    
                    <div>
                    <div className="flex-row">
                                        <div className="flex-column"> 
                                        <span className="flex-cell">
                                           Show Pull Requests Completed within: <span style={{minWidth:"5px"}} />
                                           <Dropdown
                                                    ariaLabel="Basic"                                                    
                                                    placeholder="Select an Option"
                                                    width={500}
                                                    items={this.dateSelectionChoices}
                                                    selection={this.dateSelection}
                                                    onSelect={this.onSelect}
                                                />  
                                            </span>
                                            <span className="flex-cell">
                                                <label>
                                                    Source branch (use * as a wildcard):{" "}
                                                    <input className="prinfo-branch-filter" type="text" value={this.state.sourceBranchFilter}
                                                        onChange={this.onSourceBranchFilterChange} placeholder="feature/*" />
                                                </label>
                                            </span>
                                            <span className="flex-cell">
                                                <label>
                                                    Target branch (use * as a wildcard):{" "}
                                                    <input className="prinfo-branch-filter" type="text" value={this.state.targetBranchFilter}
                                                        onChange={this.onTargetBranchFilterChange} placeholder="main" />
                                                </label>
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex-row">
                                        <br></br>
                                    </div>
                                            <div className="flex-row">
                                                    <div className="flex-column" style={{minWidth:"500px"}}>
                                                        <div className="flex-row">
                                                        <Card className="prinfo-equal-width-panel" titleProps={{text: this.displayText.value}} >
                                                        <div className="flex-cell" style={{ flexWrap: "wrap"}}>
                                                                <div className="flex-column" key={1}>
                                                                    <div className="body-m secondary-text flex-center" style={{textAlign:"center" }}>Count</div>
                                                                    <div className="title-m flex-center" style={{textAlign:"center" }}>{this.PRCount}</div>
                                                                </div>
                                                        </div>                                                      
                                                        </Card>
                                                        </div>
                                                        <div className="flex-row"> 
                                                        <div className="flex-cell flex-grow" style={{minWidth:"500px"}}>
                                                        <Card className="prinfo-equal-width-panel" titleProps={{ text:"Closed Pull Requests"}}>
                                                            <div className="flex-cell">
                                                                <table>
                                                                    <tr><td>
                                                                    <div><Bar data={closedPRChartData} height={200}></Bar></div>
                                                                    </td></tr>
                                                                    <tr><td>
                                                                    <div className="body-xs">Trends for the selected pull requests</div>
                                                                    </td></tr>
                                                                </table>
                                                            </div>
                                                        </Card>
                                                        </div>
                                                    </div>
                                                    </div>
                                                    <div className="flex-column" style={{minWidth:"500px"}}>
                                                    <div className="flex-row">
                                                    <Card className="prinfo-equal-width-panel" titleProps={{text: "Average Time Pull Requests are Open"}}>
                                                        <div className="flex-cell" style={{ flexWrap: "wrap", textAlign:"center"}}>
                                                                <div className="flex-column" style={{ minWidth: "70px" }} key={1}>
                                                                    <div className="body-m secondary-text">Days</div>
                                                                    <div className="title-m primary-text flex-center">{this.durationDisplayObject.days.toString()}</div>
                                                                </div>
                                                                <div className="flex-column" style={{ minWidth: "70px" }} key={2}>
                                                                    <div className="body-m secondary-text">Hours</div>
                                                                    <div className="title-m primary-text flex-center">{this.durationDisplayObject.hours.toString()}</div>
                                                                </div>
                                                                <div className="flex-column" style={{ minWidth: "70px" }} key={3}>
                                                                    <div className="body-m secondary-text">Minutes</div>
                                                                    <div className="title-m primary-text flex-center">{this.durationDisplayObject.minutes.toString()}</div>
                                                                </div>
                                                                <div className="flex-column" style={{ minWidth: "70px" }} key={4}>
                                                                    <div className="body-m secondary-text">Seconds</div>
                                                                    <div className="title-m primary-text flex-center">{this.durationDisplayObject.seconds.toString()}</div>
                                                                </div>
                                                        </div>
                                                    </Card>
                                                    </div>
                                                    <div className="flex-row">
                                                        <div className="flex-cell" style={{minWidth:"500px"}}>
                                                        <Card className="prinfo-equal-width-panel" titleProps={{ text:"Open Time Trends (2 week interval)"}}>
                                                            <div className="flex-cell">
                                                            <table>
                                                                    <tr><td>
                                                                    <div className="flex-cell"><Bar data={durationTrenChartData} height={200}></Bar></div>
                                                                    </td></tr>                                                                                                                       
                                                                    <tr><td>
                                                                    <div className="flex-cell body-xs">Trends for the selected pull requests</div>
                                                                    </td></tr>                                                                
                                                            </table>
                                                            </div>
                                                        </Card>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex-column" style={{minWidth:"500px"}}>
                                                    <div className="flex-row">
                                                    <Card className="prinfo-equal-width-panel" titleProps={{text: "Average Pull Request Size"}}>
                                                        <div className="flex-cell" style={{ flexWrap: "wrap", textAlign:"center"}}>
                                                                <div className="flex-column" style={{ minWidth: "120px" }} key={1}>
                                                                    <div className="body-m secondary-text">Files</div>
                                                                    <div className="title-m primary-text flex-center">{this.averageFiles.toFixed(1)}</div>
                                                                </div>
                                                                <div className="flex-column" style={{ minWidth: "120px" }} key={2}>
                                                                    <div className="body-m secondary-text">Lines Changed</div>
                                                                    <div className="title-m primary-text flex-center">{this.averageLines.toFixed(1)}</div>
                                                                </div>
                                                        </div>
                                                        <div className="flex-cell body-xs">
                                                            {this.sizeLoading ? "Loading size for pull requests... (" + this.sizedPRCount + " of " + this.PRCount + ")" : "Based on " + this.sizedPRCount + " of " + this.PRCount + " pull requests"}
                                                        </div>
                                                    </Card>
                                                    </div>
                                                    <div className="flex-row">
                                                        <div className="flex-cell" style={{minWidth:"500px"}}>
                                                        <Card className="prinfo-equal-width-panel" titleProps={{ text:"Size Trends (2 week interval)"}}>
                                                            <div className="flex-cell">
                                                            <table>
                                                                    <tr><td>
                                                                    <div className="flex-cell"><Bar data={filesTrendChartData} height={100}></Bar></div>
                                                                    </td></tr>
                                                                    <tr><td>
                                                                    <div className="flex-cell"><Bar data={linesTrendChartData} height={100}></Bar></div>
                                                                    </td></tr>
                                                                    <tr><td>
                                                                    <div className="flex-cell body-xs">Lines changed = lines added + lines removed</div>
                                                                    </td></tr>
                                                            </table>
                                                            </div>
                                                        </Card>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex-row">
                                                <div className="flex-column" style={{minWidth:"350px"}}>
                                                    <Card className="prinfo-data-card"  titleProps={{ text: "Target Branches" }}>
                                                    <div className="flex-row" style={{ flexWrap: "wrap" }}>
                                                        <table className="prinfo-data-table">
                                                            <thead>
                                                                <tr>
                                                                    <th></th>
                                                                    <th style={{textAlign:"center", minWidth:"85px"}}>Count</th>
                                                                    <th style={{textAlign:"center", minWidth:"85px"}}>Percent</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                            {this.targetBranches.map((items, index) => (
                                                                <tr>
                                                                    <td className="body-m secondary-text">{items.name}</td>
                                                                    <td className="body-m primary-text" style={{textAlign:"center", minWidth:"85px"}}>{items.value}</td>
                                                                    <td className="body-m primary-text" style={{textAlign:"center", minWidth:"85px"}}>{(items.value / this.PRCount * 100).toFixed(2)}%</td>
                                                                </tr>
                                                            ))}
                                                            </tbody>
                                                        </table>
                                                        </div>
                                                    </Card>
                                                </div>
                                                <div className="flex-column" style={{minWidth:"450"}}>
                                                    <Card className="flex-grow">
                                                    <div className="flex-row" style={{minWidth:"450px"}}>
                                                            <Doughnut data={targetBranchChartData} height={200}>
                                                            </Doughnut>
                                                        </div>
                                                    </Card>
                                                </div>
                                            </div>
                                            <div className="flex-row">
      
                                            </div>
                                            <div className="flex-row">
                                                <div className="flex-column" style={{minWidth:"350px"}}>
                                                    <Card className="prinfo-data-card" titleProps={{ text: "PR Code Reviewers" }}>
                                                        <div className="flex-row" style={{ flexWrap: "wrap" }}>             
                                                        <table className="prinfo-data-table">
                                                            <thead>
                                                                <tr>
                                                                    <th></th>
                                                                    <th style={{textAlign:"center", minWidth:"60px"}}>Count</th>
                                                                    <th style={{textAlign:"center", minWidth:"100px"}}>Percent of PRs</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                            <Observer selectedItem={this.approverList}>
                                                                {(props: { selectedItem: statKeepers.IReviewWithVote[] }) => {
                                                                    return ( 
                                                                        <>
                                                                            {props.selectedItem.map((items, index) => (
                                                                            <tr>
                                                                                <td className="body-m secondary-text">{items.name}</td>
                                                                                <td className="body-m primary-text" style={{textAlign:"center", minWidth:"60px"}}>{items.value}</td>
                                                                                <td style={{textAlign:"center", minWidth:"100px"}}>{(items.value / this.PRCount * 100).toFixed(2)}%</td>
                                                                            </tr>
                                                                        ))}
                                                                        </>
                                                                    )}
                                                                }
                                                            </Observer>
                                                            </tbody>
                                                        </table>
                                                        </div>                                
                                                    </Card>
                                                </div>
                                                {/* Removing the Doughnut when there are too many reviewers */}
                                                {smallNumberOfReviewers && 
                                                    <div className="flex-column" style={{minWidth:"590px"}}>
                                                        <Card className="flex-grow">
                                                            <div className="flex-row flex-grow flex-cell" style={{minWidth:"550px",height:"220"}}>
                                                                <Doughnut  data={reviewerPieChartData} height={220}></Doughnut>
                                                            </div>
                                                        </Card>
                                                    </div>
                                                }
                                                <div className="flex-column">
                                                    <Card>
                                                        <div className="flex-row" style={{minWidth:smallNumberOfReviewers ? 400 : 800, height:smallNumberOfReviewers ? 400 : 800}}>
                                                            <Bar data={reviewerBarChartData} options={stackedChartOptions} height={300}></Bar>                                    
                                                        </div>
                                                    </Card>
                                                </div>
                                            </div>

                                            <div className="flex-row">
                                            <div className="flex-column" style={{minWidth:"350px"}}>
                                                    <Card className="prinfo-data-card" titleProps={{ text: "Approval by Team/Groups" }}>
                                                        <div className="flex-row" style={{ flexWrap: "wrap" }}>             
                                                        <table className="prinfo-data-table">
                                                            <thead>
                                                                <tr>
                                                                    <th></th>
                                                                    <th style={{textAlign:"center", minWidth:"60px"}}>Count</th>
                                                                    <th style={{textAlign:"center", minWidth:"100px"}}>Percent of PRs</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                            {this.approvalGroupList.map((items, index) => (
                                                                <tr>
                                                                    <td className="body-m secondary-text">{items.name}</td>
                                                                    <td className="body-m primary-text" style={{textAlign:"center", minWidth:"60px"}}>{items.value}</td>
                                                                    <td style={{textAlign:"center", minWidth:"100px"}}>{(items.value / this.PRCount * 100).toFixed(2)}%</td>
                                                                </tr>
                                                            ))}
                                                            </tbody>
                                                        </table>
                                                        </div>                                
                                                    </Card>
                                                    
                                                </div>
                                                <Card>
                                                    <div className="flex-row" style={{minWidth:this.myBarChartDims.width, height:"200"}}>
                                                        <>
                                                            <Bar data={groupBarChartData} options={stackedChartOptions} height={200}></Bar>
                                                        </>
                                                    </div>
                                                </Card>
                                                
                                            </div>
                                            
                                            </div>

                    {isToastVisible && (
                    <Toast
                        ref={this.toastRef}
                        message={this.state.exception}
                        callToAction="OK"
                        onCallToActionClick={() => {this.setState({isToastFadingOut:true, isToastVisible:false,exception:"",repository:this.state.repository})}}
                        />
                    )}
                    </Page>
                );
            }
       
        }
        else { //else not done loading, so show spinner
            return(                      
                <Page className="flex-grow">                    
                        <Header title="Repository PR Stats" titleSize={TitleSize.Large} />
                        <Card className="flex-grow flex-center bolt-table-card" contentProps={{ contentPadding: true }}>                            
                            <div className="flex-cell">
                                <Spinner label="Loading ..." size={SpinnerSize.large} />
                            </div>          
                        </Card>
                    </Page>
            );

        }
    }
}

showRootComponent(<RepositoryServiceHubContent />);