const asyncHandler = require('express-async-handler')
const User = require("../models/userModel");
const generateToken = require("../config/generateToken")

const registerUser = asyncHandler(async(req,res)=>{
    const {name , email , password , pic} = req.body ;

    if(!name || !email || !password){
        res.status(400) ;
        throw new Error('Please Enter all the fields') ;
    }

    const userExists = await User.findOne({
        email 
    })

    if(userExists){
        res.status(400)
        throw new Error('User already exists')
    }

    const user = await User.create({
        name , 
        email , 
        password, 
        pic
    }) ;

    if(user){
        res.status(201).json({
            _id : user._id ,
            name : user.name ,
            email: user.email ,
            pic : user.pic ,
            token : generateToken(user._id)
        });
    }
    else {
        res.status(400) ;
        throw new Error('Failed to create the user')
    }
})

const authUser = asyncHandler(async(req,res)=>{
    const {email , password} = req.body ;
    const user = await User.findOne({email}) ;
    if(user && (await user.matchPassword(password))){
        res.json({
            _id : user._id ,
            name : user.name ,
            email: user.email ,
            pic : user.pic ,
            token : generateToken(user._id)
        })
    }
    else {
        res.status(401) ;
        throw new Error('Invalid email or password') ;
    }
})

// /api/user?search=abhishek
const allUsers = asyncHandler(async (req, res) => {
    const keyword = req.query.search
      ? {
          $or: [
            { name: { $regex: req.query.search, $options: "i" } },
            { email: { $regex: req.query.search, $options: "i" } },
          ],
        }
      : {};
    const users = await User.find(keyword).find({ _id: { $ne: req.user._id } });
    res.send(users);
  });

  
const isValidPublicKey = (publicKey) => {
    return publicKey &&
        publicKey.kty === 'RSA' &&
        typeof publicKey.n === 'string' &&
        typeof publicKey.e === 'string';
}

const setPublicKey = asyncHandler(async (req, res) => {
    const { publicKey } = req.body;
    if (!isValidPublicKey(publicKey)) {
        return res.status(400).json({ message: 'A valid RSA public key is required' });
    }
    const user = await User.findById(req.user._id);
    if (!user) {
        return res.status(404).json({ message: 'User not found' });
    }
    user.publicKey = JSON.stringify(publicKey);
    await user.save();
    res.status(200).json({ message: 'Public key updated successfully' });
});

const getPublicKey = asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const user = await User.findById(userId);
    if (!user || !user.publicKey) {
        return res.status(404).json({ message: 'Public key not found' });
    }
    res.status(200).json({ publicKey: user.publicKey });
});

module.exports = {registerUser , authUser , allUsers, setPublicKey, getPublicKey}
