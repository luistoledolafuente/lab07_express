import db from "../models/index.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
dotenv.config();
const User = db.user;
const Role = db.role;
const errorResponse = (res, status, message, details = null) => {
  return res.status(status).json({ success: false, message, ...(details && { details }) });
};
const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const generateTokens = (userId) => {
  const accessToken = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN });
  const refreshToken = jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN });
  return { accessToken, refreshToken };
};
export const signup = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { username, email, password, roles } = req.body || {};
    if (!username || !email || !password) { await t.rollback(); return errorResponse(res, 400, "Faltan campos requeridos"); }
    if (username.length < 3) { await t.rollback(); return errorResponse(res, 400, "Username debe tener al menos 3 caracteres"); }
    if (!isValidEmail(email)) { await t.rollback(); return errorResponse(res, 400, "Email invalido"); }
    if (password.length < 6) { await t.rollback(); return errorResponse(res, 400, "Password debe tener al menos 6 caracteres"); }
    const exists = await User.findOne({ where: { [db.Sequelize.Op.or]: [{ username }, { email }] }, transaction: t });
    if (exists) { await t.rollback(); return errorResponse(res, 400, "Username o email ya en uso"); }
    const rolesCount = await Role.count({ transaction: t });
    if (rolesCount === 0) { await t.rollback(); return errorResponse(res, 500, "No existen roles en BD"); }
    const user = await User.create({ username, email, password: bcrypt.hashSync(password, 10) }, { transaction: t });
    let rolesToAssign = [];
    if (Array.isArray(roles) && roles.length > 0) {
      const foundRoles = await Role.findAll({ where: { name: roles }, transaction: t });
      if (foundRoles.length !== roles.length) { await t.rollback(); return errorResponse(res, 400, "Rol no existe"); }
      rolesToAssign = foundRoles;
    } else {
      const defaultRole = await Role.findOne({ where: { name: "user" }, transaction: t });
      if (!defaultRole) { await t.rollback(); return errorResponse(res, 500, "No existe rol user"); }
      rolesToAssign = [defaultRole];
    }
    await user.setRoles(rolesToAssign, { transaction: t });
    await t.commit();
    return res.status(201).json({ success: true, message: "Usuario registrado", data: { id: user.id, username: user.username, email: user.email, roles: rolesToAssign.map(r => r.name) } });
  } catch (error) {
    await t.rollback();
    if (error.name === "SequelizeUniqueConstraintError") return errorResponse(res, 400, "Username o email ya en uso");
    return errorResponse(res, 500, "Error al registrar", error.message);
  }
};
export const signin = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return errorResponse(res, 400, "Email y password requeridos");
    const user = await User.findOne({ where: { email }, include: { model: Role, through: { attributes: [] } } });
    if (!user) return errorResponse(res, 404, "Usuario no encontrado");
    if (!bcrypt.compareSync(password, user.password)) return errorResponse(res, 401, "Password incorrecto");
    const { accessToken, refreshToken } = generateTokens(user.id);
    await User.update({ refreshToken }, { where: { id: user.id } });
    return res.status(200).json({ success: true, message: "Login exitoso", data: { id: user.id, username: user.username, email: user.email, roles: user.roles?.map(r => r.name) || [], accessToken, refreshToken } });
  } catch (error) { return errorResponse(res, 500, "Error en login", error.message); }
};
export const refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) return errorResponse(res, 400, "Refresh token requerido");
    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    const user = await User.findOne({ where: { id: decoded.id, refreshToken }, include: { model: Role, through: { attributes: [] } } });
    if (!user) return errorResponse(res, 403, "Refresh token invalido");
    const tokens = generateTokens(user.id);
    await User.update({ refreshToken: tokens.refreshToken }, { where: { id: user.id } });
    return res.status(200).json({ success: true, message: "Tokens renovados", data: { id: user.id, username: user.username, email: user.email, roles: user.roles?.map(r => r.name) || [], accessToken: tokens.accessToken, refreshToken: tokens.refreshToken } });
  } catch (error) {
    if (error.name === "TokenExpiredError") return errorResponse(res, 401, "Refresh token expirado");
    if (error.name === "JsonWebTokenError") return errorResponse(res, 401, "Refresh token invalido");
    return errorResponse(res, 500, "Error al renovar", error.message);
  }
};
export const logout = async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) return errorResponse(res, 400, "Refresh token requerido");
    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    const user = await User.findOne({ where: { id: decoded.id } });
    if (!user) return errorResponse(res, 404, "Usuario no encontrado");
    await User.update({ refreshToken: null }, { where: { id: user.id } });
    return res.status(200).json({ success: true, message: "Logout exitoso" });
  } catch (error) {
    if (error.name === "JsonWebTokenError") return errorResponse(res, 401, "Refresh token invalido");
    return errorResponse(res, 500, "Error en logout", error.message);
  }
};
