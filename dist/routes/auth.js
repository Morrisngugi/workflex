"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcrypt_1 = __importDefault(require("bcrypt"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const typeorm_1 = require("typeorm");
const User_1 = require("../entity/User");
const router = (0, express_1.Router)();
router.post('/register', async (req, res) => {
    const { email, password, name, role } = req.body;
    const userRepo = (0, typeorm_1.getRepository)(User_1.User);
    const existing = await userRepo.findOne({ where: { email } });
    if (existing)
        return res.status(409).json({ message: 'Email already exists' });
    const hashed = await bcrypt_1.default.hash(password, 10);
    const user = userRepo.create({ email, password: hashed, name, role });
    await userRepo.save(user);
    res.status(201).json({ message: 'User registered' });
});
router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    const userRepo = (0, typeorm_1.getRepository)(User_1.User);
    const user = await userRepo.findOne({ where: { email } });
    if (!user)
        return res.status(401).json({ message: 'Invalid credentials' });
    const valid = await bcrypt_1.default.compare(password, user.password);
    if (!valid)
        return res.status(401).json({ message: 'Invalid credentials' });
    const token = jsonwebtoken_1.default.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.json({ token });
});
exports.default = router;
