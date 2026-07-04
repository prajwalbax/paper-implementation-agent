# Research Paper Implementation Agent

## Goal
Build a FastAPI-based system that ingests research papers and helps generate structured implementation plans.

## Core Features
- Upload paper PDF / provide arXiv link
- Extract title, task, dataset, architecture, metrics
- Generate implementation checklist
- Answer questions about the paper
- Suggest repo/module structure for implementation

## Planned API Endpoints
- POST /papers/upload
- POST /papers/extract
- POST /plans/generate
- POST /qa/ask

## Tech Stack
- FastAPI
- Pydantic
- Python
- Retrieval / LLM integration
- Docker

## Milestone 1
Implement paper upload + basic structured extraction.