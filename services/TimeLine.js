const TimeLine = async() => {
    try {
        const toDate = Math.floor(Date.now() / 1000);
        const fromDate = toDate - (2 * 24 * 60 * 60);

        const fromDateFormatted = new Date(fromDate * 1000).toLocaleString();
        const toDateFormatted = new Date(toDate * 1000).toLocaleString();

        console.log(`Starting fetching data from: ${fromDateFormatted}`);
        console.log(`Fetching data till: ${toDateFormatted}`);

        return {fromDate,toDate};
    } catch (error) {
        return error;
    }
}

module.exports = TimeLine;