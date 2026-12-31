const handleProfile= (req, res, db)=> {
    const { id } = req.params;
    // No email here: anyone can call this route with any id
    db.select('id', 'name', 'entries', 'joined').from('users').where({
        id: id
    })
    .then(user => {
        if (user.length) {
            res.json(user[0])
        } else {
            res.status(400).json('User not found')
        }
    })
    .catch(err => res.status(400).json('Error getting user'))
}

export default handleProfile;