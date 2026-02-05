const filterFromDB = (charge_list="", payment_intent_list="") => {
    const postData = {
        charge_list: charge_list,
        payment_intent_list: payment_intent_list
    };

    fetch("https://naharrelief.youronlineconversation.com/usman/filter.php", {
        method: "POST",
        header: {
            'Content-Type': 'application/json; charset=UTF-8'
        },
        body: JSON.stringify(postData)
    })
    .then(response => response.text())
    .then(data => console.log(data))
    .catch(error => console.error('Error:', error));
}

const filterStripe = async(charges) => {

    let filter1 = [];
    let charge_list = [];
    let payment_intent_list = [];

    charges.forEach(charge => {
        // if(charge.charge_id !== "" && charge.payment_intent !== "" && charge.amount >= 5){
        //     if(Object.keys(metadata).length > 0){

        //     }else{
        //         return;
        //     }
        // }else{
        //     return;
        // }
        filter1.push(charge)
        charge_list.push(charge.status);
        // payment_intent_list.push(charge.payment_intent);
    });

    // console.log(filter1);
    filterFromDB(charge_list);


}

module.exports = {
  filterStripe
};
