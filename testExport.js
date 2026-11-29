// testExport.js
const express = require('express');

// Test the routes imports
try {
    const authRoutes = require('./routes/auth');
    console.log('Type of authRoutes:', typeof authRoutes);
    console.log('Value of authRoutes:', authRoutes);
    console.log('Is authRoutes a function?', typeof authRoutes === 'function');
} catch (error) {
    console.error('Error loading authRoutes:', error.message);
}

try {
    const examRoutes = require('./routes/exams');
    console.log('Type of examRoutes:', typeof examRoutes);
    console.log('Value of examRoutes:', examRoutes);
    console.log('Is examRoutes a function?', typeof examRoutes === 'function');
} catch (error) {
    console.error('Error loading examRoutes:', error.message);
}

try {
    const questionRoutes = require('./routes/questions');
    console.log('Type of questionRoutes:', typeof questionRoutes);
    console.log('Value of questionRoutes:', questionRoutes);
    console.log('Is questionRoutes a function?', typeof questionRoutes === 'function');
} catch (error) {
    console.error('Error loading questionRoutes:', error.message);
}

try {
    const resultRoutes = require('./routes/results');
    console.log('Type of resultRoutes:', typeof resultRoutes);
    console.log('Value of resultRoutes:', resultRoutes);
    console.log('Is resultRoutes a function?', typeof resultRoutes === 'function');
} catch (error) {
    console.error('Error loading resultRoutes:', error.message);
}