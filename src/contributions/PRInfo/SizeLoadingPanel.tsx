import * as React from "react";
import { Spinner, SpinnerSize } from "azure-devops-ui/Spinner";

export function SizeLoadingPanel(props:{loading:boolean, children:React.ReactNode})
{
    return (
        <div className="prinfo-size-panel" aria-busy={props.loading}>
            <div className={props.loading ? "prinfo-size-panel-content prinfo-size-panel-dimmed" : "prinfo-size-panel-content"}>
                {props.children}
            </div>
            {props.loading &&
                <div className="prinfo-size-panel-overlay" role="status">
                    <Spinner label="Loading..." size={SpinnerSize.medium} />
                </div>
            }
        </div>
    );
}
