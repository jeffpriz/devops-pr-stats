import * as statKeepers from "./statKeepers";
import { Chart } from "chart.js";

function parseColorVar(name:string):number[] | undefined
{
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
    const parts = (raw.match(/[\d.]+/g) || []).map(Number);
    return parts.length >= 3 ? parts : undefined;
}

export function isDarkTheme():boolean
{
    const bg = parseColorVar("--background-color") || parseColorVar("--palette-neutral-0");
    if(bg)
    {
        return (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) < 128;
    }
    return false;
}

export function applyThemeToCharts():void
{
    const dark = isDarkTheme();
    const defaults:any = Chart.defaults.global;
    const text = parseColorVar("--text-primary-color");
    const textColor = dark ? "#f0f0f0" : (text ? `rgb(${text[0]},${text[1]},${text[2]})` : "#666666");
    defaults.defaultFontColor = textColor;
    defaults.defaultColor = dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.1)";
    if(Chart.defaults.scale && Chart.defaults.scale.gridLines)
    {
        Chart.defaults.scale.gridLines.color = dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.1)";
        Chart.defaults.scale.gridLines.zeroLineColor = dark ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.25)";
    }
    if(dark)
    {
        document.body.style.color = textColor;
    }
}

export interface IChartDataset
{
    data:number[],
    backgroundColor:string[]
}
export interface IChartData
{
    labels:string[],
    datasets:IChartDataset[]
}

export interface IBarChartDataset
{
    type:string,
    label:string,
    data:number[],
    backgroundColor:string,
    fill:boolean
}

export interface ILineChartDataset
{
    type:string,
    label:string,
    data:number[],
    backgroundColor:string,
    borderColor:string,
    fill:boolean
}

export interface IBarChartData
{
    labels:string[],
    datasets:IBarChartDataset[]
}

export var  stackedChartOptions = {
    scales: {
      yAxes: [
        {
          stacked: true,
          ticks: {
            beginAtZero: true,
          },
        },
      ],
      xAxes: [
        {
          stacked: true,
        },
      ],
    },
  }

export interface BarChartSize{
    height?:number,
    width?:number

}
export var NoVoteChartColor = "#990000";
export var ApproveChartColor = "#b3d9ff";
export var WaitVoteChartColor ="#661aff";
export var RunningAverageChartColor = "#ff6600";
export var RejectVoteChartColor = "#e67300";

export var chartDataColors= [        
    '#F06B4F',
    '#b370b3', 
    '#221166',     
    '#F2AE52', 
    '#B0CD6D', 
    '#A33120',
    '#36A2EB',
    '#FFCE56',        
    '#00b300',
    '#0066ff',
    '#cc7a00',
    '#ffd11a',
    '#004080',
    '#99994d',
    '#d699ff',
    '#990000',
    '#4400cc',
    '#999900',
    '#204060',
    '#9494b8',
    '#b3d9ff',
    '#8080ff',
    '#e6ac00',
    '#4d0000',
    '#ffcc99',
    '#ff1a8c',
];

export function getPieChartInfo(data:statKeepers.INameCount[]):IChartData
{
    var d:IChartData = {labels:[],datasets:[]};
    var ds:IChartDataset ={data:[], backgroundColor:[]};
    var ndx:number =0;
    
    data.forEach((i)=>{
        d.labels.push(i.name);
        ds.backgroundColor.push(chartDataColors[ndx]);
        ds.data.push(i.value);
        ndx++;
        if(ndx >= chartDataColors.length)
        {
            ndx = 0;
        }
        
    });
    d.datasets.push(ds);

    return d;
}


export function getDurationBarChartInfo(data:statKeepers.IDurationSlice[]):IBarChartData
{
  var d:IBarChartData = {labels:[], datasets:[]};
  var durationSliceDataset:IBarChartDataset= {type:"bar", label:"Avg. Duration For Dates (hrs)", backgroundColor:ApproveChartColor, data:[], fill:true};
  var runningAverageDataset:ILineChartDataset={type:"line", label:"Running Average Duration (hrs)", backgroundColor:RunningAverageChartColor, borderColor:RunningAverageChartColor, data:[], fill:false};

  if(data.length > 26)
  {
    let endofData =  data.length;
    let datatostartfrom = data.length-26;
    data = data.slice(datatostartfrom,endofData);
  }
  data.forEach((thisSlice)=>{
      d.labels.push(thisSlice.startDate.toLocaleDateString())
      let thissliceAvgDuration:number = 0;
      let thissliceRunningDuration:number =0;
      if(thisSlice.PRCount > 0)
      {
        thissliceAvgDuration = Number.parseFloat((thisSlice.minutes / thisSlice.PRCount / 60).toFixed(2));
      }
      if(thisSlice.runningTotalCount > 0)
      {
        thissliceRunningDuration = Number.parseFloat((Math.floor(thisSlice.runningTotalMinutes / thisSlice.runningTotalCount)/60).toFixed(2));
      }
      
      
      durationSliceDataset.data.push(thissliceAvgDuration);
      runningAverageDataset.data.push(thissliceRunningDuration);
  });
  
  d.datasets.push(runningAverageDataset);
  d.datasets.push(durationSliceDataset);
  return d;

}

export function getSizeTrendChartInfo(data:statKeepers.IDurationSlice[])
{
  var d:{labels:string[], datasets:{type:string, label:string, data:(number|null)[], borderColor:string, backgroundColor:string, fill:boolean, yAxisID:string}[]} = {labels:[], datasets:[]};
  var filesDataset = {type:"line", label:"Running Average Files Changed", data:[] as (number|null)[], borderColor:"#0078d4", backgroundColor:"#0078d4", fill:false, yAxisID:"files"};
  var linesDataset = {type:"line", label:"Running Average Lines Changed", data:[] as (number|null)[], borderColor:RunningAverageChartColor, backgroundColor:RunningAverageChartColor, fill:false, yAxisID:"lines"};
  var periodFilesDataset = {type:"bar", label:"Avg. Files Changed For Dates", data:[] as (number|null)[], borderColor:"#0078d4", backgroundColor:"rgba(0,120,212,0.4)", fill:true, yAxisID:"files"};
  var periodLinesDataset = {type:"bar", label:"Avg. Lines Changed For Dates", data:[] as (number|null)[], borderColor:RunningAverageChartColor, backgroundColor:"rgba(255,102,0,0.4)", fill:true, yAxisID:"lines"};

  if(data.length > 26)
  {
    data = data.slice(data.length-26, data.length);
  }
  data.forEach((thisSlice)=>{
      d.labels.push(thisSlice.startDate.toLocaleDateString());
      filesDataset.data.push(thisSlice.runningSizedPRCount > 0 ? Number.parseFloat((thisSlice.runningFiles / thisSlice.runningSizedPRCount).toFixed(2)) : null);
      linesDataset.data.push(thisSlice.runningSizedPRCount > 0 ? Number.parseFloat((thisSlice.runningLines / thisSlice.runningSizedPRCount).toFixed(2)) : null);
      periodFilesDataset.data.push(thisSlice.sizedPRCount > 0 ? Number.parseFloat((thisSlice.files / thisSlice.sizedPRCount).toFixed(2)) : null);
      periodLinesDataset.data.push(thisSlice.sizedPRCount > 0 ? Number.parseFloat((thisSlice.lines / thisSlice.sizedPRCount).toFixed(2)) : null);
  });

  d.datasets.push(filesDataset);
  d.datasets.push(linesDataset);
  d.datasets.push(periodFilesDataset);
  d.datasets.push(periodLinesDataset);
  return d;
}

export var sizeTrendChartOptions = {
  scales: {
    yAxes: [
      { id:"files", position:"left", ticks:{beginAtZero:true}, scaleLabel:{display:true, labelString:"Files"} },
      { id:"lines", position:"right", ticks:{beginAtZero:true}, scaleLabel:{display:true, labelString:"Lines"}, gridLines:{drawOnChartArea:false} }
    ]
  }
};

export function getPullRequestsCompletedChartInfo(data:statKeepers.IDurationSlice[]):IBarChartData
{
  var d:IBarChartData = {labels:[], datasets:[]};
  var durationSliceDataset:IBarChartDataset= {type:"bar", label:"Closed Pull Requests", backgroundColor:ApproveChartColor, data:[], fill:true};
  if(data.length > 26)
  {
    let endofData =  data.length;
    let datatostartfrom = data.length-26;
    data = data.slice(datatostartfrom,endofData);
  }
  
  data.forEach((thisSlice)=>{
    d.labels.push(thisSlice.startDate.toLocaleDateString())
    
    durationSliceDataset.data.push(thisSlice.PRCount);
    
  });
  d.datasets.push(durationSliceDataset);
  
  return d;

}

export function getStackedBarChartInfo(data:statKeepers.IReviewWithVote[], exclude:string):IBarChartData
{
    var d:IBarChartData = {labels:[], datasets:[]};
    var countWaitVotes = statKeepers.getTotalCountForVoteWait(data);
    var countRejectVotes = statKeepers.getTotalCountForVoteReject(data);
    var approveDS:IBarChartDataset = {label:"Approve Votes", backgroundColor:ApproveChartColor, data:[],type:"bar", fill:true};
    var rejectDS:IBarChartDataset = {label:"Reject Votes", backgroundColor:RejectVoteChartColor, data:[], type:"bar", fill:true};
    var noVoteDS:IBarChartDataset = {label:"Did Not Vote", backgroundColor:NoVoteChartColor, data:[], type:"bar", fill:true};
    var waitVoteDS:IBarChartDataset = {label:"Waiting For Author", backgroundColor:WaitVoteChartColor, data:[], type:"bar", fill:true};

    data.forEach((thisData)=>{
        if(thisData.name != exclude)
        {
            d.labels.push(thisData.name);
            approveDS.data.push(thisData.voteApprove);            
            noVoteDS.data.push(thisData.notVote);
            if(countWaitVotes > 0)
              { waitVoteDS.data.push(thisData.voteWait); }
            if(countRejectVotes > 0)            
              { rejectDS.data.push(thisData.voteReject); }
        }
    });

    d.datasets.push(noVoteDS);
    d.datasets.push(approveDS);
    if(countWaitVotes > 0)
      { d.datasets.push(waitVoteDS); }
    if(countRejectVotes > 0) 
      {d.datasets.push(rejectDS);}
    
    return d;
}