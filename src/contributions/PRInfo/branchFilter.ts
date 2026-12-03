export function matchesSourceBranch(sourceRefName:string, filter:string):boolean
{
    if(!filter)
    {
        return true;
    }

    const prefix = "refs/heads/";
    const branch = sourceRefName.indexOf(prefix) === 0 ? sourceRefName.substring(prefix.length) : sourceRefName;
    const parts = filter.split("*");
    if(parts.length === 1)
    {
        return branch === filter;
    }

    if(branch.indexOf(parts[0]) !== 0)
    {
        return false;
    }

    let position = parts[0].length;
    for(let i = 1; i < parts.length - 1; i++)
    {
        const index = branch.indexOf(parts[i], position);
        if(index < 0)
        {
            return false;
        }
        position = index + parts[i].length;
    }

    const suffix = parts[parts.length - 1];
    return branch.length - suffix.length >= position &&
        branch.substring(branch.length - suffix.length) === suffix;
}
