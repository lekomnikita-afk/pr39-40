require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.json());
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'health',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});
app.get('/health', async (req, res) => {
    try {
      await pool.query('SELECT 1 AS status');
      res.json({ status: 'ok', db: 'connected' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Database connection failed' });
    }
});
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
app.get('/health-info', async (req, res) => {
    try {
      const { blood_type, student_id } = req.query;
      let sql = `
        SELECT h.id, h.student_id, s.full_name, h.blood_type, h.allergies, h.last_checkup 
        FROM health_info h
        LEFT JOIN students s ON h.student_id = s.id
        WHERE 1=1
      `;
      const params = [];
      if (blood_type) {
        sql += ' AND h.blood_type = ?';
        params.push(blood_type);
      }
      if (student_id) {
        sql += ' AND h.student_id = ?';
        params.push(Number(student_id));
      }
      const [rows] = await pool.query(sql, params);
      res.json(rows);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch health info' });
    }
});
app.get('/health-info/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    try {
      const [rows] = await pool.query('SELECT * FROM health_info WHERE id = ?', [id]);
      if (!rows.length) {
        return res.status(404).json({ error: 'Health record not found' });
      }
      res.json(rows[0]);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch health record' });
    }
});
app.post('/health-info', async (req, res) => {
    const { student_id, blood_type, allergies, last_checkup } = req.body;
    if (!student_id || !Number.isInteger(Number(student_id)) || Number(student_id) <= 0) {
      return res.status(400).json({ error: 'student_id обязателен и должен быть положительным числом' });
    }
    if (!blood_type || typeof blood_type != 'string' || blood_type.trim().length == 0) {
      return res.status(400).json({ error: 'blood_type обязателен и должен быть непустой строкой' });
    }
    try {
      const [result] = await pool.query(
        'INSERT INTO health_info (student_id, blood_type, allergies, last_checkup) VALUES (?, ?, ?, ?)',
        [
          Number(student_id),
          blood_type.trim(),
          allergies ? String(allergies).trim() : 'Нет',
          last_checkup || null
        ]
      );
      const [createdRows] = result.insertId
        ? await pool.query('SELECT * FROM health_info WHERE id = ?', [result.insertId])
        : await pool.query('SELECT * FROM health_info WHERE student_id = ?', [Number(student_id)]);
      res.status(201).json(createdRows[0]);
    } catch (err) {
      console.error(err);
      if (err.code == 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({ error: 'Студент с таким student_id не найден в таблице students' });
      }
      if (err.code == 'ER_DUP_ENTRY') {
        return res.status(400).json({ error: 'Медкарта для этого student_id уже существует' });
      }
      if (err.code == 'ER_TRUNCATED_WRONG_VALUE') {
        return res.status(400).json({ error: 'Неверный формат даты (используйте YYYY-MM-DD)' });
      }  
      res.status(500).json({ error: 'Failed to create health info', details: err.message });
    }
});
app.put('/health-info/:id', async (req, res) => {
    const id = Number(req.params.id);
    const { student_id, blood_type, allergies, last_checkup } = req.body;
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    if (!student_id || !Number.isInteger(Number(student_id)) || Number(student_id) <= 0) {
      return res.status(400).json({ error: 'student_id is required' });
    }
    if (!blood_type || typeof blood_type != 'string' || blood_type.trim().length == 0) {
      return res.status(400).json({ error: 'blood_type is required' });
    }
    try {
      const [found] = await pool.query('SELECT id FROM health_info WHERE id = ?', [id]);
      if (!found.length) {
        return res.status(404).json({ error: 'Health record not found' });
      }
      await pool.query(
        'UPDATE health_info SET student_id = ?, blood_type = ?, allergies = ?, last_checkup = ? WHERE id = ?',
        [Number(student_id), blood_type.trim(), allergies || 'Нет', last_checkup || null, id]
      );
      const [updated] = await pool.query('SELECT * FROM health_info WHERE id = ?', [id]);
      res.json(updated[0]);
    } catch (err) {
      console.error(err);
      if (err.code == 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({ error: 'Student with specified student_id does not exist' });
      }
      res.status(500).json({ error: 'Failed to update health record', details: err.message });
    }
});
app.delete('/health-info/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid ID' });
    }
    try {
      const [result] = await pool.query('DELETE FROM health_info WHERE id = ?', [id]);
      if (result.affectedRows == 0) {
        return res.status(404).json({ error: 'Health record not found' });
      }
      res.status(204).send(); 
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to delete health record', details: err.message });
    }
});